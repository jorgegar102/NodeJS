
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

// Crear usuario
router.post('/admin/usuarios/crear', upload.single('foto'), (req, res) => {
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
  const { nombre, descripcion } = req.body;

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
  const { nombre, descripcion } = req.body;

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
