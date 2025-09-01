const bcrypt = require('bcryptjs');
const User = require('../models/User');

async function loginPage(req, res) {
  res.render('login', { title: 'Login' });
}

async function login(req, res) {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) {
      req.flash('error', 'Username atau password salah');
      return res.redirect('/login');
    }
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      req.flash('error', 'Username atau password salah');
      return res.redirect('/login');
    }
    // store minimal user in session
    req.session.user = { _id: user._id, username: user.username, role: user.role, managedRoom: user.managedRoom };
    req.flash('success', 'Berhasil login');
    if (user.role === 'SUPER_ADMIN') return res.redirect('/super/control-sentral');
    return res.redirect('/admin/kontrol-perangkat');
  } catch (e) {
    console.error(e);
    req.flash('error', 'Terjadi kesalahan');
    res.redirect('/login');
  }
}

async function logout(req, res) {
  req.session.destroy(() => {
    res.redirect('/');
  });
}

module.exports = { loginPage, login, logout };
