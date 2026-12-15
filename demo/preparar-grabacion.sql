-- Solo para grabar el video: sobre una COPIA de backend/data/demo-jurado.db, pasa la última revisión simulada de la
-- demo a hoy a las 8:30 a. m. de Bogotá, para que la vista Revisión no muestre "no se pudo revisar".
-- Uso: cp backend/data/demo-jurado.db /tmp/demo.db && sqlite3 /tmp/demo.db < demo/preparar-grabacion.sql
insert or replace into cobertura (usuario_id, radicado, fuente, dia, estado, detalle, actualizado)
  select usuario_id, radicado, fuente, date('now', '-5 hours'), estado, detalle, date('now', '-5 hours') || 'T13:32:00.000Z'
  from cobertura where dia = (select max(dia) from cobertura);
insert or replace into corridas (id, usuario_id, modo, inicio, fin, estado, resumen)
  select 'demo-programada-hoy', usuario_id, 'programada', date('now', '-5 hours') || 'T13:30:00.000Z', date('now', '-5 hours') || 'T13:32:40.000Z', 'terminada', resumen
  from corridas where modo = 'ingreso' order by inicio desc limit 1;
