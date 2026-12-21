const Notification = require("../models/Notification");

async function workspaceNotification({ event, recipient, recipientRole, type, title, message, link, attachmentUrl, attachmentName }) {
  if (!recipient) return;
  const owner = { recipient, recipientRole };
  try {
    await Notification.updateOne(
      { ...owner, event },
      { $setOnInsert: { ...owner, event, type, title, message, link, attachmentUrl, attachmentName, createdAt: new Date(), updatedAt: new Date() } },
      { upsert: true, runValidators: true, timestamps: false, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) console.error("Workspace notification:", error.message);
  }
}

module.exports = workspaceNotification;
