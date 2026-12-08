/* DonaCom · Recepción — adaptador (parte 2, v.151).
 * Se carga DESPUÉS de adaptador.js y no lo modifica: envuelve DV.llamar y atiende solo las llamadas nuevas
 * (egreso del hospital, seguimiento diario, Tratamientos ambulatorios e IDs de AVImark). Todo lo demás pasa tal cual.
 * Requiere la migración 39 en Supabase. */
(function () {
  'use strict';
  var DV = window.DV;
  if (!DV || !DV.sb || typeof DV.llamar !== 'function') return;
  var sb = DV.sb, base = DV.llamar;
  function txt(v) { return v === undefined || v === null ? '' : String(v); }
  function num(v) { var n = Number(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; }
  function textoError(e) {
    var m = String((e && e.message) || e || ''), c = e && e.code;
    if (c === 'PGRST202' || /Could not find the function|schema cache/i.test(m)) return 'Falta aplicar la migración 39 en Supabase (la función que pide la pantalla no existe todavía).';
    if (/JWT|expired|not authenticated|401/i.test(m) || c === 'PGRST301') return 'La sesión caducó. Vuelve a entrar.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No se pudo conectar. Revisa el internet e intenta de nuevo.';
    return m;
  }
  function rpc(fn, args) {
    return sb.rpc(fn, args || {}).then(function (r) {
      if (r.error) { var er = new Error(textoError(r.error)); er.code = r.error.code; throw er; }
      return r.data;
    });
  }
  var X = {
    /* Hospital: egreso con 3 tipos y seguimiento diario */
    api_hospitalEgreso: function (hosp, tipo, nota, datos, usuario) { return rpc('api_hospital_egreso', { p_hosp: txt(hosp), p_tipo: txt(tipo), p_nota: txt(nota), p_datos: datos || {}, p_usuario: txt(usuario) }); },
    api_hospitalRegistro: function (hosp, datos, usuario) { return rpc('api_hospital_registro_agregar', { p_hosp: txt(hosp), p_datos: datos || {}, p_usuario: txt(usuario) }); },
    api_hospitalRegistroBorrar: function (id, motivo, usuario) { return rpc('api_hospital_registro_borrar', { p_id: Number(id), p_motivo: txt(motivo), p_usuario: txt(usuario) }); },
    /* Tratamientos ambulatorios */
    api_ambulatorios: function () { return rpc('api_ambulatorios'); },
    api_ambCrear: function (mascota, datos, usuario) { return rpc('api_amb_crear', { p_mascota: txt(mascota), p_datos: datos || {}, p_usuario: txt(usuario) }); },
    api_ambMedAgregar: function (amb, datos, usuario) { return rpc('api_amb_med_agregar', { p_amb: txt(amb), p_datos: datos || {}, p_usuario: txt(usuario) }); },
    api_ambMedEditar: function (med, datos, usuario) { return rpc('api_amb_med_editar', { p_med: Number(med), p_datos: datos || {}, p_usuario: txt(usuario) }); },
    api_ambMedSuspender: function (med, motivo, usuario) { return rpc('api_amb_med_suspender', { p_med: Number(med), p_motivo: txt(motivo), p_usuario: txt(usuario) }); },
    api_ambAplicar: function (med, dia, usuario) { return rpc('api_amb_aplicar', { p_med: Number(med), p_dia: txt(dia), p_usuario: txt(usuario) }); },
    api_ambDesaplicar: function (med, dia, usuario) { return rpc('api_amb_desaplicar', { p_med: Number(med), p_dia: txt(dia), p_usuario: txt(usuario) }); },
    api_ambObs: function (amb, dia, texto, usuario) { return rpc('api_amb_obs', { p_amb: txt(amb), p_dia: txt(dia), p_texto: txt(texto), p_usuario: txt(usuario) }); },
    api_ambFinalizar: function (amb, tipo, fecha, motivo, usuario) { return rpc('api_amb_finalizar', { p_amb: txt(amb), p_tipo: txt(tipo), p_fecha: txt(fecha) || null, p_motivo: txt(motivo), p_usuario: txt(usuario) }); },
    api_ambAnular: function (amb, motivo, usuario) { return rpc('api_amb_anular', { p_amb: txt(amb), p_motivo: txt(motivo), p_usuario: txt(usuario) }); },
    /* ID de AVImark de dueños y mascotas (para mostrarlo en lugar del ID de DonaCom) */
    api_idsAvimark: function (clientes, mascotas) {
      return rpc('api_ids_avimark', { p_clientes: (clientes || []).map(Number).filter(function (n) { return n > 0; }), p_mascotas: (mascotas || []).map(txt).filter(Boolean) });
    }
  };
  DV.llamar = function (nombre, args) {
    var f = X[nombre];
    if (!f) return base(nombre, args);
    return Promise.resolve().then(function () { return f.apply(null, args || []); });
  };
})();
