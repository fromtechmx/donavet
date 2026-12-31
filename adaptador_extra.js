/* DonaCom · Recepción — adaptador (parte 2, v.167).
 * Se carga DESPUÉS de adaptador.js y no lo modifica: envuelve DV.llamar y atiende solo las llamadas nuevas
 * (egreso del hospital, seguimiento diario, Tratamientos ambulatorios, IDs de AVImark y, desde la v.152, el Diario de transacciones).
 * Todo lo demás pasa tal cual. Desde la v.157 también atiende: fecha del abono, aplicaciones fuera de horario con nota, ingreso automático a Hospital, editar el ingreso y cargos del hospital (migración 42).
 * Requiere las migraciones 39, 41, 42 y 43 en Supabase. */
(function () {
  'use strict';
  var DV = window.DV;
  if (!DV || !DV.sb || typeof DV.llamar !== 'function') return;
  var sb = DV.sb, base = DV.llamar;
  function txt(v) { return v === undefined || v === null ? '' : String(v); }
  function num(v) { var n = Number(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; }
  function textoError(e) {
    var m = String((e && e.message) || e || ''), c = e && e.code;
    if (c === 'PGRST202' || /Could not find the function|schema cache/i.test(m)) return 'Falta aplicar una migración en Supabase (39, 41, 42 o 43): la función que pide la pantalla no existe todavía.';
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
  /** Vuelve a pedir la hospitalización a adaptador.js para que traiga la dirección firmada de la foto («foto»). Si falla, devuelve la respuesta tal cual. */
  function conFoto(r) {
    if (!r || r.ok === false || !r.hosp || !r.hosp.consulta || !r.hosp.fotoRuta) return r;
    return base('api_hospitalConsulta', [r.hosp.consulta]).then(function (q) { if (q && q.ok && q.hosp && q.hosp.id === r.hosp.id) r.hosp = q.hosp; return r; }).catch(function () { return r; });
  }
  var X = {
    /* v.157 (migración 42) --------------------------------------------------------------------------------------------- */
    /* Abono con fecha: si no se manda fecha, sigue por el camino de siempre. */
    api_abonar: function (consulta, monto, forma, nota, usuario, fecha) {
      if (!txt(fecha)) return base('api_abonar', [consulta, monto, forma, nota, usuario]);
      return rpc('api_abonar_f', { p_consulta: txt(consulta), p_monto: num(monto), p_forma: txt(forma), p_nota: txt(nota), p_usuario: txt(usuario), p_fecha: txt(fecha) });
    },
    api_abonarDividido: function (consulta, pagos, nota, usuario, fecha) {
      if (!txt(fecha)) return base('api_abonarDividido', [consulta, pagos, nota, usuario]);
      return rpc('api_abonar_dividido_f', { p_consulta: txt(consulta), p_pagos: pagos || [], p_nota: txt(nota), p_usuario: txt(usuario), p_fecha: txt(fecha) });
    },
    api_abonoFecha: function (abono, fecha, motivo, usuario) { return rpc('api_abono_fecha', { p_abono: txt(abono), p_fecha: txt(fecha), p_motivo: txt(motivo), p_usuario: txt(usuario) }); },
    /* Hospital: las respuestas se pasan por api_hospitalConsulta para que traigan la foto firmada */
    api_hospitalAplicarExtra: function (med, momento, nota, usuario) { return rpc('api_hospital_aplicar_extra', { p_med: Number(med), p_momento: txt(momento), p_nota: txt(nota), p_usuario: txt(usuario) }).then(conFoto); },
    api_hospitalAuto: function (consulta, usuario) { return rpc('api_hospital_auto', { p_consulta: txt(consulta), p_usuario: txt(usuario) }).then(conFoto); },
    api_hospitalCatalogo: function (q) { return rpc('api_hospital_catalogo', { p_q: txt(q) }); },
    api_hospitalCargo: function (hosp, clave, cantidad, usuario) { return rpc('api_hospital_cargo_agregar', { p_hosp: txt(hosp), p_clave: txt(clave), p_cantidad: num(cantidad) || 1, p_usuario: txt(usuario) }).then(conFoto); },
    api_hospitalMedAgregar: function (hosp, datos, usuario) { return rpc('api_hospital_med_agregar_c', { p_hosp: txt(hosp), p_datos: datos || {}, p_usuario: txt(usuario) }).then(conFoto); },
    api_hospitalEditar: function (hosp, datos, usuario) {
      datos = Object.assign({}, datos || {});
      var llamar = function () { return rpc('api_hospital_editar', { p_hosp: txt(hosp), p_datos: datos, p_usuario: txt(usuario) }).then(conFoto); };
      var m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(txt(datos.foto));
      if (!m) return llamar();
      if (m[2].length > 4200000) return Promise.resolve({ ok: false, error: 'La foto pesa demasiado (máximo unos 3 MB).' });
      var bin = atob(m[2]), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var ruta = 'hospital/' + txt(hosp).replace(/[^A-Za-z0-9_-]/g, '') + '-' + Date.now() + '.' + (m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg');
      return sb.storage.from('fotos-mascotas').upload(ruta, bytes, { contentType: m[1], upsert: false }).then(function (u) {
        if (u.error) return { ok: false, error: 'No se pudo subir la foto: ' + u.error.message };
        datos.foto = ruta; return llamar();
      });
    },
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
    /* v.167 (migración 43): alta de una vacuna nueva en el catálogo desde la consulta de vacuna (sin clave de administración). */
    api_vacunaAlta: function (nombre, precio, usuario) { return rpc('api_vacuna_alta', { p_nombre: txt(nombre), p_precio: txt(precio), p_usuario: txt(usuario) }); },
    /* ID de AVImark de dueños y mascotas (para mostrarlo en lugar del ID de DonaCom) */
    api_idsAvimark: function (clientes, mascotas) {
      return rpc('api_ids_avimark', { p_clientes: (clientes || []).map(Number).filter(function (n) { return n > 0; }), p_mascotas: (mascotas || []).map(txt).filter(Boolean) });
    }
  };
  /* Llamadas que van detrás de la clave de administración (la pantalla manda la clave como primer argumento; aquí se abre el acceso, igual que en adaptador.js). */
  var G = {
    api_diarioTransacciones: function (desde, hasta) { return rpc('api_diario_transacciones', { p_desde: txt(desde) || null, p_hasta: txt(hasta) || null }); },
    /* Catálogo de precios (tarifas): lista y alta / cambio */
    api_tarifasAdmin: function (q, tipo) { return rpc('api_tarifas_admin', { p_q: txt(q) || null, p_tipo: txt(tipo) || null }); },
    api_tarifaGuardar: function (datos, usuario) { return rpc('api_tarifa_guardar', { p_datos: datos || {}, p_usuario: txt(usuario) }); }
  };
  DV.llamar = function (nombre, args) {
    var g = G[nombre];
    if (g) {
      args = args || []; var clave = args[0], resto = args.slice(1);
      return base('api_adminAbrir', [clave]).then(function (a) {
        if (!a || !a.ok) return a || { ok: false, error: 'No se pudo abrir la sección.' };
        return g.apply(null, resto).then(function (r) {
          if (r && r.bloqueado === true && !r.claveMala) return base('api_adminAbrir', [clave]).then(function (a2) { return a2 && a2.ok ? g.apply(null, resto) : a2; });
          return r;
        });
      });
    }
    var f = X[nombre];
    if (!f) return base(nombre, args);
    return Promise.resolve().then(function () { return f.apply(null, args || []); });
  };
})();
