const express = require("express");
const { isObjectIdOrHexString } = require("mongoose");
const Notification = require("../models/Notification");
const authMiddleware = require("../middleware/authMiddleware");

function recipientRouter(auth, recipientFor) {
  const router = express.Router();
  router.use(auth);
  const handle = (operation) => async (req, res) => {
    try {
      const owner = recipientFor(req);
      if (req.params.id && !isObjectIdOrHexString(req.params.id)) {
        return res.status(404).json({ message: "Notification not found." });
      }
      await operation(req, res, owner);
    } catch (error) {
      console.error("Notification operation:", error.message);
      res.status(500).json({ message: "The notification request could not be completed." });
    }
  };

  router.get("/", handle(async (req, res, owner) => {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 100;
    const page = Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1));
    const filter = { ...owner };
    if (req.query.unread === "1") filter.isRead = false;
    if (typeof req.query.category === "string" && /^[A-Za-z0-9_-]{1,50}$/.test(req.query.category)) {
      filter.type = req.query.category;
    }
    const [notifications, unreadCount, categories] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit + 1).lean(),
      Notification.countDocuments({ ...owner, isRead: false }),
      req.query.history === "1" ? Notification.distinct("type", owner) : [],
    ]);
    res.json({ notifications: notifications.slice(0, limit), unreadCount, categories, hasMore: notifications.length > limit });
  }));

  router.put("/read-all", handle(async (_req, res, owner) => {
    await Notification.updateMany({ ...owner, isRead: false }, { $set: { isRead: true } });
    res.json({ message: "All notifications marked as read." });
  }));

  router.put("/:id/read", handle(async (req, res, owner) => {
    const notification = await Notification.findOneAndUpdate({ ...owner, _id: req.params.id }, { $set: { isRead: true } }, { new: true });
    if (!notification) return res.status(404).json({ message: "Notification not found." });
    res.json({ message: "Notification marked as read.", notification });
  }));

  router.delete("/:id", handle(async (req, res, owner) => {
    const removed = await Notification.findOneAndDelete({ ...owner, _id: req.params.id });
    if (!removed) return res.status(404).json({ message: "Notification not found." });
    res.json({ message: "Notification deleted." });
  }));
  return router;
}

const router = recipientRouter(authMiddleware, (req) => ({ recipient: req.user.id, recipientRole: req.user.role }));
module.exports = router;
module.exports.recipientRouter = recipientRouter;
