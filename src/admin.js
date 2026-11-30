const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('./db');

const publicDir = path.join(__dirname, 'public');
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

// Subida de fotografías
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, publicDir),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
  })
});

// Helper de extracción y normalización de campos de usuario
function extraerUsuario(body) {
  return {
    nombre: (body.nombre || '').trim(),
    apellido1: (body.apellido1 || '').trim(),
    apellido2: (body.apellido2 || '').trim(),
    fecha_nacimiento: (body.fecha_nacimiento || '').trim(),
    correo: (body.correo || '').trim(),
    password: (body.password || '').trim(),
    telefono: (body.telefono || '').trim(),
    edad: parseInt(body.edad, 10),
    rol: body.rol === 'admin' ? 'admin' : 'usuario',
    id_grupo: body.id_grupo || null
  };
}

// Validación de usuario
function validarUsuario(u, esEdicion = false) {
  const errores = [];
  const soloTexto = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ ]+$/;

  if (u.nombre.length < 2 || !soloTexto.test(u.nombre)) errores.push('El nombre solo debe contener letras (mín. 2).');
  if (u.apellido1.length < 2 || !soloTexto.test(u.apellido1)) errores.push('El primer apellido solo debe contener letras.');
  if (u.apellido2.length < 2 || !soloTexto.test(u.apellido2)) errores.push('El segundo apellido solo debe contener letras.');
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(u.correo)) errores.push('Correo electrónico no válido.');
  if (!/^[0-9]{9}$/.test(u.telefono)) errores.push('El teléfono debe tener exactamente 9 dígitos.');
  if (isNaN(u.edad) || u.edad < 1 || u.edad > 120) errores.push('La edad debe estar entre 1 y 120.');

  const anioNac = new Date(u.fecha_nacimiento).getFullYear();
  if (!u.fecha_nacimiento || isNaN(anioNac) || anioNac < 1920 || new Date(u.fecha_nacimiento) > new Date()) {
    errores.push('Fecha de nacimiento no válida.');
  }

  if (!esEdicion && u.password.length < 4) errores.push('La contraseña debe tener al menos 4 caracteres.');
  if (esEdicion && u.password.length > 0 && u.password.length < 4) errores.push('La nueva contraseña debe tener al menos 4 caracteres.');

  return errores;
}

// Helper para responder con error y limpiar archivo subido si aplica
function errorRespuesta(res, errores, file) {
  if (file) fs.unlink(file.path, () => {});
  return res.status(400).render('error', {
    titulo: 'Datos no válidos',
    mensaje: errores.join(' | ')
  });
}

// =========================================
// PANEL PRINCIPAL
// =========================================
router.get('/admin', (req, res) => {
  res.render('admin', { titulo: 'Panel de administración' });
});

// =========================================
// GESTIÓN DE USUARIOS
// =========================================
router.get('/admin/usuarios', (req, res) => {
  const sql = `
    SELECT u.*, g.nombre AS nombre_grupo
    FROM usuarios u
    LEFT JOIN grupos g ON u.id_grupo = g.id_grupo
  `;
  db.all(sql, [], (errU, usuarios = []) => {
    db.all('SELECT * FROM grupos', [], (errG, grupos = []) => {
      const idEditar = req.query.editar;
      if (!idEditar) {
        return res.render('usuarios', { titulo: 'Gestión de usuarios', usuarios, grupos, usuarioEditar: null });
      }
      db.get('SELECT * FROM usuarios WHERE id_usuario = ?', [idEditar], (errE, usuarioEditar) => {
        res.render('usuarios', { titulo: 'Gestión de usuarios', usuarios, grupos, usuarioEditar: usuarioEditar || null });
      });
    });
  });
});

// Crear usuario
router.post('/admin/usuarios/crear', upload.single('foto'), (req, res) => {
  const u = extraerUsuario(req.body);
  const errores = validarUsuario(u, false);
  if (errores.length) return errorRespuesta(res, errores, req.file);

  const foto = req.file ? req.file.filename : null;
  const sql = `
    INSERT INTO usuarios (nombre, apellido1, apellido2, fecha_nacimiento, correo, password, telefono, edad, foto, id_grupo, rol)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  db.run(sql, [u.nombre, u.apellido1, u.apellido2, u.fecha_nacimiento, u.correo, u.password, u.telefono, u.edad, foto, u.id_grupo, u.rol], (err) => {
    if (err) return errorRespuesta(res, [err.message], req.file);
    res.redirect('/admin/usuarios');
  });
});

// Editar usuario
router.post('/admin/usuarios/editar/:id', upload.single('foto'), (req, res) => {
  const id = req.params.id;
  const u = extraerUsuario(req.body);
  const errores = validarUsuario(u, true);
  if (errores.length) return errorRespuesta(res, errores, req.file);

  db.get('SELECT * FROM usuarios WHERE id_usuario = ?', [id], (err, actual) => {
    if (err || !actual) return errorRespuesta(res, ['Usuario no encontrado'], req.file);

    const foto = req.file ? req.file.filename : actual.foto;
    const password = u.password || actual.password;
    const sql = `
      UPDATE usuarios
      SET nombre = ?, apellido1 = ?, apellido2 = ?, fecha_nacimiento = ?,
          correo = ?, password = ?, telefono = ?, edad = ?, foto = ?, id_grupo = ?, rol = ?
      WHERE id_usuario = ?
    `;
    db.run(sql, [u.nombre, u.apellido1, u.apellido2, u.fecha_nacimiento, u.correo, password, u.telefono, u.edad, foto, u.id_grupo, u.rol, id], (errUp) => {
      if (errUp) return errorRespuesta(res, [errUp.message], req.file);
      res.redirect('/admin/usuarios');
    });
  });
});

// Eliminar usuario
router.get('/admin/usuarios/eliminar/:id', (req, res) => {
  db.run('DELETE FROM usuarios WHERE id_usuario = ?', [req.params.id], () => {
    res.redirect('/admin/usuarios');
  });
});

// =========================================
// GESTIÓN DE GRUPOS
// =========================================
router.get('/admin/grupos', (req, res) => {
  db.all('SELECT * FROM grupos', [], (err, grupos = []) => {
    const idEditar = req.query.editar;
    if (!idEditar) return res.render('grupos', { titulo: 'Gestión de grupos', grupos, grupoEditar: null });

    db.get('SELECT * FROM grupos WHERE id_grupo = ?', [idEditar], (errG, grupoEditar) => {
      res.render('grupos', { titulo: 'Gestión de grupos', grupos, grupoEditar: grupoEditar || null });
    });
  });
});

// Crear grupo
router.post('/admin/grupos/crear', (req, res) => {
  const nombre = (req.body.nombre || '').trim();
  const descripcion = (req.body.descripcion || '').trim();

  if (nombre.length < 2 || nombre.length > 50) {
    return errorRespuesta(res, ['El nombre del grupo debe tener entre 2 y 50 caracteres.']);
  }
  db.run('INSERT INTO grupos (nombre, descripcion) VALUES (?, ?)', [nombre, descripcion], () => {
    res.redirect('/admin/grupos');
  });
});

// Editar grupo
router.post('/admin/grupos/editar/:id', (req, res) => {
  const nombre = (req.body.nombre || '').trim();
  const descripcion = (req.body.descripcion || '').trim();

  if (nombre.length < 2 || nombre.length > 50) {
    return errorRespuesta(res, ['El nombre del grupo debe tener entre 2 y 50 caracteres.']);
  }
  db.run('UPDATE grupos SET nombre = ?, descripcion = ? WHERE id_grupo = ?', [nombre, descripcion, req.params.id], () => {
    res.redirect('/admin/grupos');
  });
});

// Eliminar grupo
router.get('/admin/grupos/eliminar/:id', (req, res) => {
  db.run('DELETE FROM grupos WHERE id_grupo = ?', [req.params.id], () => {
    res.redirect('/admin/grupos');
  });
});

module.exports = router;
