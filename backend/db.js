const mongoose = require("mongoose");
require("dotenv").config({ quiet: true });

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        console.log("=================================");
        console.log("MongoDB connected");
        console.log("=================================");

    } catch (error) {
        console.error("MongoDB Connection Failed:");
        console.error(error.code || error.name);

        process.exit(1);
    }
};

module.exports = connectDB;
