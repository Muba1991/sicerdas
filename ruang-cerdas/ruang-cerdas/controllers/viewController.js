const Room = require('../models/Room');
const Device = require('../models/Device');
const Automation = require('../models/Automation');

async function landing(req, res) {
  res.render('landing', { title: 'Ruang Cerdas' });
}

async function superControlSentral(req, res) {
  const rooms = await Room.find().lean();
  const devices = await Device.find({ type: { $ne: 'CCTV' } }).lean();
  const anyOn = devices.some(d => d.isOn);
  res.render('super/control-sentral', { title: 'Kontrol Sentral', anyOn });
}

async function superDaftarPerangkat(req, res) {
  const rooms = await Room.find().lean();
  const devices = await Device.find().populate('room').lean();
  res.render('super/daftar-perangkat', { title: 'Daftar Perangkat', rooms, devices });
}

async function superKontrolPerangkat(req, res) {
  const rooms = await Room.find().lean();
  // load devices grouped by room
  const devices = await Device.find().lean();
  res.render('super/kontrol-perangkat', { title: 'Kontrol Perangkat', rooms, devices });
}

async function superOtomasi(req, res) {
  const auto = await Automation.findOne().lean();
  res.render('super/otomasi', { title: 'Otomasi', auto });
}

async function superManajemenData(req, res) {
  const rooms = await Room.find().lean();
  res.render('super/manajemen-data', { title: 'Manajemen Data', rooms });
}

async function adminDaftarPerangkat(req, res) {
  const roomId = req.session.user.managedRoom;
  const room = await Room.findById(roomId).lean();
  const devices = await Device.find({ room: roomId }).lean();
  res.render('admin/daftar-perangkat', { title: 'Daftar Perangkat', room, devices });
}

async function adminKontrolPerangkat(req, res) {
  const roomId = req.session.user.managedRoom;
  const room = await Room.findById(roomId).lean();
  const devices = await Device.find({ room: roomId }).lean();
  res.render('admin/kontrol-perangkat', { title: 'Kontrol Perangkat', room, devices });
}

module.exports = {
  landing,
  superControlSentral,
  superDaftarPerangkat,
  superKontrolPerangkat,
  superOtomasi,
  superManajemenData,
  adminDaftarPerangkat,
  adminKontrolPerangkat,
};
