const mongoose = require('mongoose');

const RoomSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  presence: { type: Boolean, default: false },
  presenceLastSeen: { type: Date, default: null },
  temperature: { type: Number, default: 26 }, // simulated ambient temp
}, { timestamps: true });

module.exports = mongoose.model('Room', RoomSchema);
