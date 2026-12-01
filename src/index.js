const express = require('express');
const path = require('path');
const db = require('./db');
const adminRoutes = require('./admin');
const chatRoutes = require('./chat');

const app = express();
const port = 3000;

app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// Middlewares
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Fallback para imágenes inexistentes (evita iconos rotos)
app.use((req, res, next) => {
  if (/\.(png|jpg|jpeg|webp|gif|svg)$/i.test(req.path)) {
    return res.sendFile(path.join(__dirname, 'public', 'default.png'));
  }
  next();
});

// Middleware de sesión mediante cookie
app.use((req, res, next) => {
  const cookies = {};
  (req.headers.cookie || '').split(';').forEach((c) => {
    const [k, ...v] = c.trim().split('=');
    if (k) cookies[k] = decodeURIComponent(v.join('='));
  });

  if (!cookies.id_usuario) {
    req.usuario = null;
    return next();
  }

  const sql = `
    SELECT u.*, g.nombre AS nombre_grupo
    FROM usuarios u
    LEFT JOIN grupos g ON u.id_grupo = g.id_grupo
    WHERE u.id_usuario = ?
  `;
  db.get(sql, [cookies.id_usuario], (err, user) => {
    req.usuario = user || null;
    res.locals.usuarioActual = req.usuario;
    next();
  });
});

// Rutas modulares
app.use(adminRoutes);
app.use(chatRoutes);

// Autenticación y navegación
app.get('/', (req, res) => {
  if (req.usuario) {
    return res.redirect(req.usuario.rol === 'admin' ? '/admin' : '/bienvenida');
  }
  res.render('index', { titulo: 'Iniciar Sesión' });
});

app.post('/', (req, res) => {
  const usuario = (req.body.usuario || '').trim();
  const password = req.body.password || '';
  const sql = 'SELECT * FROM usuarios WHERE (nombre = ? OR correo = ?) AND password = ?';

  db.get(sql, [usuario, usuario, password], (err, row) => {
    if (err || !row) {
      return res.status(err ? 500 : 401).render('index', {
        titulo: 'Iniciar Sesión',
        error: err ? 'Error en la base de datos' : 'Usuario o contraseña incorrectos',
        usuario
      });
    }

    res.setHeader('Set-Cookie', `id_usuario=${row.id_usuario}; Path=/; HttpOnly`);
    res.redirect(row.rol === 'admin' ? '/admin' : '/bienvenida');
  });
});

app.get('/bienvenida', (req, res) => {
  if (!req.usuario) return res.redirect('/');
  res.render('bienvenida', { titulo: 'Bienvenida', usuario: req.usuario });
});

app.get('/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'id_usuario=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  res.redirect('/');
});

app.listen(port, () => {
  console.log(`Servidor escuchando en http://localhost:${port}`);
});
