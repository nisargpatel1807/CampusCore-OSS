const router = require("express").Router();
const mongoose = require("mongoose");
const Division = require("../models/Division");
const User = require("../models/user");
const Subject = require("../models/Subject");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");
const Course = require("../models/course.JS");
const { requireFacultyProgram, validateAllocationDivisions, protectAllocationTimetable } = require("../utils/facultyPrograms");
router.use(authMiddleware);
const isAdmin = (req,res,next) => req.user?.role === "admin" ? next() : res.status(403).json({message:"Admin access required."});
router.get("/", isAdmin, async (req,res) => { try { const filter={}; if(req.query.course) filter.course=req.query.course; if(req.query.semester) filter.semester=Number(req.query.semester); res.json(await Division.find(filter).sort({course:1,semester:1,name:1}).lean()); } catch(e){res.status(500).json({message:"Failed to load divisions."});} });
router.post("/", isAdmin, async (req,res) => { try { const course=String(req.body.course||"").trim(); const semester=Number(req.body.semester); const name=String(req.body.name||"").trim().toUpperCase(); const capacity=Number(req.body.capacity||60); if(!course || !Number.isInteger(semester)||semester<1||semester>20||! /^[A-Z0-9_-]{1,10}$/.test(name)) return res.status(400).json({message:"Course, valid semester and division name are required."}); const doc=await Division.create({course,semester,name,capacity}); res.status(201).json(doc); } catch(e){res.status(e.code===11000?409:400).json({message:e.code===11000?"This division already exists for the selected course and semester.":"Could not create division."});} });
router.put("/:id", isAdmin, async (req,res) => { try { if(!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({message:"Invalid division ID."}); const update={}; if(req.body.name!==undefined) update.name=String(req.body.name).trim().toUpperCase(); if(req.body.capacity!==undefined) update.capacity=Number(req.body.capacity); if(req.body.active!==undefined) update.active=Boolean(req.body.active); const d=await Division.findByIdAndUpdate(req.params.id,update,{new:true,runValidators:true}); if(!d)return res.status(404).json({message:"Division not found."}); res.json(d); } catch(e){res.status(e.code===11000?409:400).json({message:"Could not update division."});} });
router.delete("/:id", isAdmin, async (req,res)=>{try{ const d=await Division.findById(req.params.id); if(!d)return res.status(404).json({message:"Division not found."}); const students=await User.countDocuments({role:"student",course:d.course,semester:d.semester,division:d.name}); if(students) return res.status(409).json({message:`Cannot delete: ${students} student(s) are assigned. Reassign them first.`}); await d.deleteOne(); res.json({message:"Division deleted."}); }catch(e){res.status(500).json({message:"Could not delete division."});}});
router.get("/students", isAdmin, async (req,res)=>{try{const f={role:"student"};if(req.query.course)f.course=req.query.course;if(req.query.semester)f.semester=Number(req.query.semester);if(req.query.division)f.division=String(req.query.division).toUpperCase();if(req.query.unassigned==="true"){f.$or=[{division:{$exists:false}},{division:""},{division:null}];}res.json(await User.find(f).select("-password").sort({course:1,semester:1,division:1,name:1}).lean());}catch(e){res.status(500).json({message:"Could not load students."});}});
async function divisionAssignmentFields(body, courseName, semester) {
  if (typeof body.division !== "string") return null;
  const division = body.division.trim().toUpperCase();
  if (division && !await Division.exists({ course: courseName, semester, name: division, active: true })) return null;

  const course = await Course.findOne({ courseName }).select("department")
    .populate("department", "departmentName").lean();
  if (!course) return null;

  const fields = { division };
  if (course.department) {
    fields.departmentId = course.department._id;
    fields.department = course.department.departmentName;
  }
  return fields;
}

router.put("/students/:id/assignment", isAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid student ID." });
    const student = await User.findOne({ _id: req.params.id, role: "student" }).select("course semester").lean();
    if (!student) return res.status(404).json({ message: "Student not found." });

    if ((req.body.course !== undefined && req.body.course !== student.course) ||
        (req.body.semester !== undefined && Number(req.body.semester) !== student.semester)) {
      return res.status(400).json({ message: "Division assignment cannot change the student's course or semester." });
    }
    const fields = await divisionAssignmentFields(req.body, student.course, student.semester);
    if (!fields) return res.status(400).json({ message: "Select an active division for this course and semester or explicitly clear it." });

    const updated = await User.findOneAndUpdate(
      { _id: student._id, role: "student", course: student.course, semester: student.semester },
      { $set: fields, $push: { enrollmentAudit: { action: "division_changed", actor: req.user.id, at: new Date(), semester: student.semester, division: fields.division } } },
      { new: true, runValidators: true }
    ).select("-password");
    if (!updated) return res.status(409).json({ message: "Enrollment changed. Refresh and try again." });
    res.json({ message: fields.division ? "Student division assigned." : "Student division cleared.", student: updated });
  } catch (error) {
    res.status(500).json({ message: "Could not update student division." });
  }
});

router.put("/students/bulk-assignment", isAdmin, async (req, res) => {
  try {
    const ids = Array.isArray(req.body.studentIds) ? [...new Set(req.body.studentIds.map(String))] : [];
    const course = String(req.body.course || "").trim();
    const semester = Number(req.body.semester);
    if (!ids.length || ids.some((id) => !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ message: "Select valid student IDs." });
    }
    if (!course || !Number.isInteger(semester) || semester < 1 || semester > 20) {
      return res.status(400).json({ message: "Course and semester are required." });
    }

    const filter = { _id: { $in: ids }, role: "student", course, semester };
    if (await User.countDocuments(filter) !== ids.length) {
      return res.status(400).json({ message: "Every selected student must belong to this course and semester." });
    }
    const fields = await divisionAssignmentFields(req.body, course, semester);
    if (!fields) return res.status(400).json({ message: "Select an active division for this course and semester or explicitly clear it." });
    const result = await User.updateMany(filter, {
      $set: fields,
      $push: { enrollmentAudit: { action: "division_changed", actor: req.user.id, at: new Date(), semester, division: fields.division } }
    }, { runValidators: true });
    res.json({ message: "Updated " + result.modifiedCount + " student(s).", modifiedCount: result.modifiedCount });
  } catch (error) {
    res.status(500).json({ message: "Bulk division assignment failed." });
  }
});
router.get("/subjects", isAdmin, async (req,res)=>{try{const f={};if(req.query.course){const c=await Course.findOne({courseName:req.query.course}).select("_id").lean();if(!c)return res.json([]);f.course=c._id;}if(req.query.semester)f.semester=Number(req.query.semester);const subjects=await Subject.find(f).populate("course","courseName courseCode").populate("teacher","name id_no email").sort({subjectName:1}).lean();res.json(subjects);}catch(e){res.status(500).json({message:"Could not load subject allocations."});}});
router.put("/subjects/:id/divisions", isAdmin, async (req, res) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: "Invalid subject." });
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ message: "Subject not found." });
    const course = await Course.findById(subject.course);
    if (!course) return res.status(409).json({ message: "The subject’s program is missing." });
    const divisions = await validateAllocationDivisions(subject, course, req.body.divisions, { requireSelection: !!subject.teacher });
    if (subject.teacher) {
      const faculty = await User.findById(subject.teacher);
      await requireFacultyProgram(faculty, course);
    }
    await protectAllocationTimetable(subject, { teacher: subject.teacher, course: course._id, semester: subject.semester, divisions });
    subject.divisions = divisions;
    await subject.save();
    res.json({ message: "Subject division allocation saved.", subject });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.status ? error.message : "Could not save subject division allocation." });
  }
});
module.exports = router;
