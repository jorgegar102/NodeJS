const express = require('express');
const router = express.Router();
const db = require('./db');

// Middleware para verificar autenticación
function autenticado(req, res, next) {
  if (!req.usuario) return res.redirect('/');
  next();
}

// Verifica si el usuario es admin o pertenece al grupo
function tieneAccesoGrupo(usuario, idGrupo) {
  return usuario.rol === 'admin' || Number(usuario.id_grupo) === Number(idGrupo);
}

// Redirección al chat del grupo del usuario
router.get('/chat', autenticado, (req, res) => {
  if (req.usuario.id_grupo) return res.redirect('/chat/' + req.usuario.id_grupo);
  if (req.usuario.rol === 'admin') return res.redirect('/admin/grupos');
  res.render('error', {
    titulo: 'Sin grupo asignado',
    mensaje: 'No perteneces a ningún grupo actualmente. Contacta al administrador.'
  });
});

// Ver el chat de un grupo específico
router.get('/chat/:id_grupo', autenticado, (req, res) => {
  const idGrupo = Number(req.params.id_grupo);

  if (!tieneAccesoGrupo(req.usuario, idGrupo)) {
    return res.status(403).render('error', {
      titulo: 'Acceso denegado',
      mensaje: 'Acceso denegado: solo los miembros de este grupo pueden ver y hablar en este chat.'
    });
  }

  db.get('SELECT * FROM grupos WHERE id_grupo = ?', [idGrupo], (errG, grupo) => {
    if (errG || !grupo) {
      return res.status(404).render('error', { titulo: 'Grupo no encontrado', mensaje: 'El grupo no existe.' });
    }

    db.all('SELECT id_usuario, nombre, apellido1, foto, rol FROM usuarios WHERE id_grupo = ?', [idGrupo], (errM, miembros = []) => {
      const sqlMensajes = `
        SELECT m.*, u.nombre AS autor_nombre, u.apellido1 AS autor_apellido, u.foto AS autor_foto
        FROM mensajes m
        JOIN usuarios u ON m.id_emisor = u.id_usuario
        WHERE m.id_grupo = ?
        ORDER BY m.fech_envio ASC, m.id_mensaje ASC
      `;

      db.all(sqlMensajes, [idGrupo], (errMsg, mensajes = []) => {
        res.render('chat', {
          titulo: 'Chat - ' + grupo.nombre,
          grupo,
          miembros,
          mensajes: mensajes || [],
          usuario: req.usuario
        });
      });
    });
  });
});

// Enviar mensaje en el chat
router.post('/chat/:id_grupo/enviar', autenticado, (req, res) => {
  const idGrupo = Number(req.params.id_grupo);
  const contenido = (req.body.mensaje || '').trim();

  if (!tieneAccesoGrupo(req.usuario, idGrupo)) {
    return res.status(403).send('No tienes permiso para escribir en este grupo.');
  }

  if (!contenido) return res.redirect('/chat/' + idGrupo);

  const sql = `
    INSERT INTO mensajes (id_emisor, contenido, id_receptor, id_grupo, fech_envio)
    VALUES (?, ?, 0, ?, datetime('now', 'localtime'))
  `;
  db.run(sql, [req.usuario.id_usuario, contenido, idGrupo], () => {
    res.redirect('/chat/' + idGrupo);
  });
});

module.exports = router;
