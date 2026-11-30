
const express = require('express');
const router = express.Router();
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const publicDir = path.join(__dirname, 'public');
const dbPath = path.join(__dirname, 'Database.db');

if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

// Configuración de subida de fotografías
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, publicDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ storage });

// Conexión a la base de datos
const db = new sqlite3.Database(dbPath);

// =========================================
// PANEL DE ADMINISTRACIÓN
// =========================================

// Menú principal del administrador
router.get('/admin', (req, res) => {
  res.render('admin', {
    titulo: 'Panel de administración'
  });
});

// =========================================
// GESTIÓN DE USUARIOS
// =========================================

router.get('/admin/usuarios', (req, res) => {
  const sqlUsuarios = `
    SELECT u.*, g.nombre AS nombre_grupo
    FROM usuarios u
    LEFT JOIN grupos g ON u.id_grupo = g.id_grupo
  `;

  db.all(sqlUsuarios, [], (err, usuarios = []) => {
    if (err) {
      return res.status(500).send('Error al cargar usuarios: ' + err.message);
    }

    db.all('SELECT * FROM grupos', [], (errG, grupos = []) => {
      if (errG) {
        return res.status(500).send('Error al cargar grupos: ' + errG.message);
      }

      const idEditar = req.query.editar;

      if (!idEditar) {
        return res.render('usuarios', {
          titulo: 'Gestión de usuarios',
          usuarios,
          grupos,
          usuarioEditar: null
        });
      }

      db.get(
        'SELECT * FROM usuarios WHERE id_usuario = ?',
        [idEditar],
        (errU, usuarioEditar) => {
          if (errU) {
            return res.status(500).send('Error al buscar usuario: ' + errU.message);
          }

          res.render('usuarios', {
            titulo: 'Gestión de usuarios',
            usuarios,
            grupos,
            usuarioEditar: usuarioEditar || null
          });
        }
      );
    });
  });
});

// Validación de datos de usuario en servidor
function validarUsuario(body, esEdicion = false) {
  const errores = [];
  const nombre = body.nombre ? body.nombre.trim() : '';
  const apellido1 = body.apellido1 ? body.apellido1.trim() : '';
  const apellido2 = body.apellido2 ? body.apellido2.trim() : '';
  const correo = body.correo ? body.correo.trim() : '';
  const telefono = body.telefono ? body.telefono.trim() : '';
  const edad = parseInt(body.edad, 10);
  const fecha = body.fecha_nacimiento ? body.fecha_nacimiento.trim() : '';
  const password = body.password ? body.password.trim() : '';

  const soloTextoRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ ]+$/;

  if (nombre.length < 2 || nombre.length > 40 || !soloTextoRegex.test(nombre)) {
    errores.push('El nombre debe contener solo letras y tener entre 2 y 40 caracteres.');
  }
  if (apellido1.length < 2 || apellido1.length > 40 || !soloTextoRegex.test(apellido1)) {
    errores.push('El primer apellido debe contener solo letras y tener entre 2 y 40 caracteres.');
  }
  if (apellido2.length < 2 || apellido2.length > 40 || !soloTextoRegex.test(apellido2)) {
    errores.push('El segundo apellido debe contener solo letras y tener entre 2 y 40 caracteres.');
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(correo)) {
    errores.push('El correo electrónico no es válido (ejemplo: usuario@dominio.com).');
  }

  const telRegex = /^[0-9]{9}$/;
  if (!telRegex.test(telefono)) {
    errores.push('El teléfono debe tener exactamente 9 dígitos numéricos.');
  }

  if (isNaN(edad) || edad < 1 || edad > 100) {
    errores.push('La edad debe ser un número entero entre 1 y 100.');
  }

  const hoy = new Date();
  const fechaNac = new Date(fecha);
  const anio = fechaNac.getFullYear();
  if (!fecha || isNaN(fechaNac.getTime()) || anio < 1920 || fechaNac > hoy) {
    errores.push('La fecha de nacimiento no es válida (el año debe estar entre 1920 y hoy).');
  }

  if (!esEdicion && password.length < 4) {
    errores.push('La contraseña debe tener al menos 4 caracteres.');
  } else if (esEdicion && password.length > 0 && password.length < 4) {
    errores.push('La nueva contraseña debe tener al menos 4 caracteres.');
  }

  return errores;
}

// Crear usuario
router.post('/admin/usuarios/crear', upload.single('foto'), (req, res) => {
  const errores = validarUsuario(req.body, false);
  if (errores.length > 0) {
    if (req.file) fs.unlink(req.file.path, () => { });
    return res.status(400).render('error', {
      titulo: 'Datos no válidos',
      mensaje: errores.join(' | ')
    });
  }

  const {
    nombre,
    apellido1,
    apellido2,
    fecha_nacimiento,
    correo,
    password,
    telefono,
    edad,
    rol,
    id_grupo
  } = req.body;

  const foto = req.file ? req.file.filename : null;
  const rolFinal = rol === 'admin' ? 'admin' : 'usuario';
  const grupoFinal = id_grupo && id_grupo !== '' ? id_grupo : null;

  const sql = `
    INSERT INTO usuarios
    (nombre, apellido1, apellido2, fecha_nacimiento, correo,
     password, telefono, edad, foto, id_grupo, rol)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  db.run(
    sql,
    [
      nombre, apellido1, apellido2, fecha_nacimiento,
      correo, password, telefono, edad, foto, grupoFinal, rolFinal
    ],
    err => {
      if (err) {
        return res.status(400).send('Error al crear usuario: ' + err.message);
      }

      res.redirect('/admin/usuarios');
    }
  );
});

// Editar usuario
router.post('/admin/usuarios/editar/:id', upload.single('foto'), (req, res) => {
  const id = req.params.id;

  const errores = validarUsuario(req.body, true);
  if (errores.length > 0) {
    if (req.file) fs.unlink(req.file.path, () => { });
    return res.status(400).render('error', {
      titulo: 'Datos no válidos',
      mensaje: errores.join(' | ')
    });
  }

  const {
    nombre,
    apellido1,
    apellido2,
    fecha_nacimiento,
    correo,
    password,
    telefono,
    edad,
    rol,
    id_grupo
  } = req.body;

  db.get(
    'SELECT * FROM usuarios WHERE id_usuario = ?',
    [id],
    (err, actual) => {
      if (err || !actual) {
        return res.status(404).send('Usuario no encontrado');
      }

      const nuevaFoto = req.file ? req.file.filename : actual.foto;
      const nuevaPassword =
        password && password.trim() !== '' ? password : actual.password;

      const rolFinal = rol === 'admin' ? 'admin' : 'usuario';
      const grupoFinal = id_grupo && id_grupo !== '' ? id_grupo : null;

      const sql = `
        UPDATE usuarios
        SET nombre = ?, apellido1 = ?, apellido2 = ?,
            fecha_nacimiento = ?, correo = ?, password = ?,
            telefono = ?, edad = ?, foto = ?, id_grupo = ?, rol = ?
        WHERE id_usuario = ?
      `;

      db.run(
        sql,
        [
          nombre, apellido1, apellido2, fecha_nacimiento,
          correo, nuevaPassword, telefono, edad,
          nuevaFoto, grupoFinal, rolFinal, id
        ],
        errUp => {
          if (errUp) {
            return res.status(400).send('Error al actualizar usuario: ' + errUp.message);
          }

          res.redirect('/admin/usuarios');
        }
      );
    }
  );
});

// Eliminar usuario
router.get('/admin/usuarios/eliminar/:id', (req, res) => {
  db.run(
    'DELETE FROM usuarios WHERE id_usuario = ?',
    [req.params.id],
    err => {
      if (err) {
        return res.status(400).send('Error al borrar usuario: ' + err.message);
      }

      res.redirect('/admin/usuarios');
    }
  );
});

// =========================================
// GESTIÓN DE GRUPOS
// =========================================

router.get('/admin/grupos', (req, res) => {
  db.all('SELECT * FROM grupos', [], (err, grupos = []) => {
    if (err) {
      return res.status(500).send('Error al cargar grupos: ' + err.message);
    }

    const idEditar = req.query.editar;

    if (!idEditar) {
      return res.render('grupos', {
        titulo: 'Gestión de grupos',
        grupos,
        grupoEditar: null
      });
    }

    db.get(
      'SELECT * FROM grupos WHERE id_grupo = ?',
      [idEditar],
      (errG, grupoEditar) => {
        if (errG) {
          return res.status(500).send('Error al buscar grupo: ' + errG.message);
        }

        res.render('grupos', {
          titulo: 'Gestión de grupos',
          grupos,
          grupoEditar: grupoEditar || null
        });
      }
    );
  });
});

// Crear grupo
router.post('/admin/grupos/crear', (req, res) => {
  const nombre = req.body.nombre ? req.body.nombre.trim() : '';
  const descripcion = req.body.descripcion ? req.body.descripcion.trim() : '';

  if (nombre.length < 2 || nombre.length > 50) {
    return res.status(400).render('error', {
      titulo: 'Grupo no válido',
      mensaje: 'El nombre del grupo debe tener entre 2 y 50 caracteres.'
    });
  }

  db.run(
    'INSERT INTO grupos (nombre, descripcion) VALUES (?, ?)',
    [nombre, descripcion],
    err => {
      if (err) {
        return res.status(400).send('Error al crear grupo: ' + err.message);
      }

      res.redirect('/admin/grupos');
    }
  );
});

// Editar grupo
router.post('/admin/grupos/editar/:id', (req, res) => {
  const nombre = req.body.nombre ? req.body.nombre.trim() : '';
  const descripcion = req.body.descripcion ? req.body.descripcion.trim() : '';

  if (nombre.length < 2 || nombre.length > 50) {
    return res.status(400).render('error', {
      titulo: 'Grupo no válido',
      mensaje: 'El nombre del grupo debe tener entre 2 y 50 caracteres.'
    });
  }

  db.run(
    'UPDATE grupos SET nombre = ?, descripcion = ? WHERE id_grupo = ?',
    [nombre, descripcion, req.params.id],
    err => {
      if (err) {
        return res.status(400).send('Error al actualizar grupo: ' + err.message);
      }

      res.redirect('/admin/grupos');
    }
  );
});

// Eliminar grupo
router.get('/admin/grupos/eliminar/:id', (req, res) => {
  db.run(
    'DELETE FROM grupos WHERE id_grupo = ?',
    [req.params.id],
    err => {
      if (err) {
        return res.status(400).send('Error al borrar grupo: ' + err.message);
      }

      res.redirect('/admin/grupos');
    }
  );
});

module.exports = router;
