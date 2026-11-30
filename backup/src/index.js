const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const adminRoutes = require('./admin');
const chatRoutes = require('./chat');

const app = express();
const port = 3000;

// Configuración de Pug como motor de plantillas
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// Conexión a la base de datos Database.db
const dbPath = path.join(__dirname, 'Database.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error al conectar con la base de datos:', err.message);
  } else {
    console.log('Conectado a la base de datos Database.db');
  }
});

// Middlewares
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Fallback para imágenes que no existan en disco (evita 404 e iconos rotos)
app.use((req, res, next) => {
  if (/\.(png|jpg|jpeg|webp|gif|svg)$/i.test(req.path)) {
    return res.sendFile(path.join(__dirname, 'public', 'default.png'));
  }
  next();
});

// Middleware de sesión simple mediante cookies
app.use((req, res, next) => {
  const cookieHeader = req.headers.cookie;
  req.cookies = {};
  if (cookieHeader) {
    cookieHeader.split(';').forEach((c) => {
      const [key, ...v] = c.trim().split('=');
      if (key) req.cookies[key] = decodeURIComponent(v.join('='));
    });
  }

  const idUsuario = req.cookies.id_usuario;
  if (idUsuario) {
    const sql = `
      SELECT u.*, g.nombre AS nombre_grupo
      FROM usuarios u
      LEFT JOIN grupos g ON u.id_grupo = g.id_grupo
      WHERE u.id_usuario = ?
    `;
    db.get(sql, [idUsuario], (err, user) => {
      req.usuario = user || null;
      res.locals.usuarioActual = user || null;
      next();
    });
  } else {
    req.usuario = null;
    res.locals.usuarioActual = null;
    next();
  }
});

// Rutas de administración y chat
app.use(adminRoutes);
app.use(chatRoutes);

// Ruta GET principal: muestra el formulario de login usando index.pug
app.get('/', (req, res) => {
  if (req.usuario) {
    if (req.usuario.rol === 'admin') {
      return res.redirect('/admin');
    }
    return res.redirect('/bienvenida');
  }
  res.render('index', { titulo: 'Iniciar Sesión' });
});

// Ruta POST para procesar las credenciales
app.post('/login', (req, res) => {
  const { usuario, password } = req.body;
  const sql = 'SELECT * FROM usuarios WHERE (nombre = ? OR correo = ?) AND password = ?';

  db.get(sql, [usuario, usuario, password], (err, row) => {
    if (err) {
      return res.render('error', { titulo: 'Error', mensaje: 'Error en la base de datos' });
    }
    if (!row) {
      return res.render('error', { titulo: 'Error', mensaje: 'Usuario o contraseña incorrectos' });
    }

    res.setHeader('Set-Cookie', `id_usuario=${row.id_usuario}; Path=/; HttpOnly`);

    if (row.rol === 'admin') {
      return res.redirect('/admin');
    }
    res.redirect('/bienvenida');
  });
});

// Ruta de bienvenida para usuarios autenticados
app.get('/bienvenida', (req, res) => {
  if (!req.usuario) {
    return res.redirect('/');
  }
  res.render('bienvenida', {
    titulo: 'Bienvenida',
    usuario: req.usuario
  });
});

// Ruta para cerrar sesión
app.get('/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'id_usuario=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  res.redirect('/');
});

app.listen(port, () => {
  console.log(`Servidor escuchando en http://localhost:${port}`);
});
