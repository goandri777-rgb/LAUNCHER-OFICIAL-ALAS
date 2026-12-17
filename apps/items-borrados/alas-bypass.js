/**
 * alas-bypass.js — Entrada de Items Borrados con la sesión del launcher ALAS.
 *
 * Corre DESPUÉS de app.js (defer, en orden). Espera a que alas-client.js
 * resuelva la sesión (window.__alasAuthReady) y arranca la app con el usuario
 * del launcher. Sin sesión, alas-client.js ya redirige al launcher (o muestra
 * su aviso si está embebido). No hay login local.
 */
(function () {
  'use strict';

  var LAUNCHER_URL = (window.ALAS_SSO_CONFIG || {}).launcherUrl || 'https://launcher-oficial-alas.vercel.app';

  /* Roles del launcher → etiqueta visible */
  var ROLE_LABELS = {
    admin:      'Administrador',
    supervisor: 'Supervisor',
    operario:   'Operario',
    operador:   'Operador',
    invitado:   'Invitado',
    visor:      'Visor',
  };

  function getRoleLabel(role) {
    return ROLE_LABELS[role] || role || '';
  }

  function redirectToLauncher() {
    if (window.AlasAuthClient && typeof window.AlasAuthClient.logout === 'function') {
      window.AlasAuthClient.logout();
    } else {
      window.location.replace(LAUNCHER_URL);
    }
  }

  function applyBypass(user) {
    // window.currentUser con el formato que app.js espera
    window.currentUser = {
      nombre: user.name  || user.email || 'Operador',
      rol:    user.role  || 'visor',
      id:     user.userId,
      email:  user.email,
    };

    // Ocultar loader y login, mostrar app
    var loader       = document.getElementById('loader');
    var loginOverlay = document.getElementById('loginOverlay');
    var appMain      = document.getElementById('appMain');

    if (loader)       { loader.classList.add('hide'); loader.style.opacity = '0'; loader.style.display = 'none'; }
    if (loginOverlay) loginOverlay.style.display = 'none';
    if (appMain)      appMain.style.display = 'flex';

    // Chip de usuario
    var nameEl  = document.getElementById('sidebarUserName');
    var roleEl  = document.getElementById('sidebarUserRole');
    var chipEl  = document.getElementById('ssoUserChip');
    if (nameEl) nameEl.textContent = window.currentUser.nombre;
    if (roleEl) roleEl.textContent = getRoleLabel(window.currentUser.rol);
    if (chipEl) chipEl.style.display = 'flex';
    if (typeof window.updateSidebarAvatar === 'function') {
      try { window.updateSidebarAvatar(window.currentUser.nombre); } catch (e) {}
    }

    // Menús según rol
    var role = window.currentUser.rol;
    if (role === 'admin' || role === 'supervisor') {
      var adminTitle    = document.getElementById('navAdminTitle');
      var btnAdminUsers = document.getElementById('btnAdminUsers');
      if (adminTitle)    adminTitle.style.display    = 'block';
      if (btnAdminUsers) btnAdminUsers.style.display = 'flex';
    }
    if (role === 'admin' || role === 'operario' || role === 'operador') {
      var btnImport = document.getElementById('btnImport');
      if (btnImport) btnImport.style.display = 'flex';
    }

    // logout() y doSessionExpired() vuelven al launcher
    window.logout = redirectToLauncher;
    window.doSessionExpired = function () {
      try { sessionStorage.removeItem('cri_user'); } catch (e) {}
      window.currentUser = null;
      if (typeof window.stopNotifPolling === 'function') window.stopNotifPolling();
      redirectToLauncher();
    };

    // Arrancar la app
    if (typeof window.renderDashboard    === 'function') window.renderDashboard();
    if (typeof window.startNotifPolling  === 'function') window.startNotifPolling(true);

    console.info('[ALAS] Sesión del launcher. Bienvenido,', window.currentUser.nombre);
  }

  var ready = window.__alasAuthReady || Promise.resolve(false);
  ready.then(function (ok) {
    var c = window.AlasAuthClient;
    if (ok && c && c.isAuthenticated && c.user) {
      applyBypass(c.user);
    } else {
      // alas-client.js ya muestra el aviso o redirige; acá solo se deja el loader.
      var t = document.getElementById('loaderTitle');
      if (t) t.textContent = 'Sin sesión: volviendo al launcher...';
    }
  });
})();
