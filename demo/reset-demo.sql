attach '/private/tmp/claude-501/s/528573251539/scratchpad/app-antes-demo.db' as a;
update main.eventos set visto = (select x.visto from a.eventos x where x.id = main.eventos.id)
  where id in (select id from (select id, visto from main.eventos except select id, visto from a.eventos));
update main.procesos set acceso_pedido = (select x.acceso_pedido from a.procesos x where x.usuario_id = main.procesos.usuario_id and x.radicado = main.procesos.radicado)
  where radicado in (select radicado from (select usuario_id, radicado, acceso_pedido from main.procesos except select usuario_id, radicado, acceso_pedido from a.procesos));
select 'pendientes', (select count(*) from (select id, visto from main.eventos except select id, visto from a.eventos)) + (select count(*) from (select radicado, acceso_pedido from main.procesos except select radicado, acceso_pedido from a.procesos));
delete from main.tareas; insert into main.tareas select * from a.tareas;
select 'tareas', count(*) from main.tareas;
