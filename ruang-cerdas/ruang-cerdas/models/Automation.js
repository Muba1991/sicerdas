const mongoose = require('mongoose');

const AutomationSchema = new mongoose.Schema({
  minutesWithoutPresence: { type: Number, default: 10 }, // default 10 minutes
}, { timestamps: true });

module.exports = mongoose.model('Automation', AutomationSchema);
