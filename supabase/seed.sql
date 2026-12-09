insert into public.tenants (id, name, personality_prompt)
values (
  '00000000-0000-4000-8000-000000000001',
  'Clínica Dental Sonríe',
  'Tono cercano y profesional. Tutea al paciente y responde en mensajes cortos.'
);

insert into public.services (tenant_id, name, duration_minutes, price_cents)
values
  ('00000000-0000-4000-8000-000000000001', 'Consulta y diagnóstico', 30, 2500),
  ('00000000-0000-4000-8000-000000000001', 'Limpieza dental', 45, 3500),
  ('00000000-0000-4000-8000-000000000001', 'Blanqueamiento dental', 60, 15000),
  ('00000000-0000-4000-8000-000000000001', 'Resina (curación)', 45, 4500),
  ('00000000-0000-4000-8000-000000000001', 'Extracción simple', 45, 6000),
  ('00000000-0000-4000-8000-000000000001', 'Valoración de ortodoncia', 30, 3000);

insert into public.availability_rules (tenant_id, weekday, start_time, end_time)
select '00000000-0000-4000-8000-000000000001', weekday, shift.start_time, shift.end_time
from (values ('09:00'::time, '13:00'::time, 6), ('15:00', '19:00', 5))
  as shift (start_time, end_time, last_weekday)
cross join lateral generate_series(1, shift.last_weekday) as weekday;

insert into public.availability_exceptions (tenant_id, starts_on, ends_on, reason)
values
  ('00000000-0000-4000-8000-000000000001', '2026-12-25', '2026-12-25', 'Navidad'),
  ('00000000-0000-4000-8000-000000000001', '2027-01-01', '2027-01-01', 'Año Nuevo'),
  ('00000000-0000-4000-8000-000000000001', '2027-02-08', '2027-02-09', 'Carnaval');

insert into public.knowledge_items (tenant_id, title, content)
values
  (
    '00000000-0000-4000-8000-000000000001',
    'Dirección y parqueadero',
    'Estamos en la Av. República de El Salvador y Suiza, Edificio Sonríe, piso 3, Quito. Hay parqueadero para pacientes en el subsuelo del edificio.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Formas de pago',
    'Aceptamos efectivo, tarjetas de crédito y débito, y transferencias bancarias. Los tratamientos desde $100 se pueden diferir hasta 6 meses sin intereses con tarjeta de crédito.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Política de cancelación',
    'Puedes cancelar o reprogramar tu cita sin costo hasta 24 horas antes. Si no puedes asistir, avísanos para ofrecer el espacio a otro paciente.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Primera visita',
    'En la primera visita hacemos una consulta y diagnóstico completo. Llega 10 minutos antes con tu cédula y, si tienes radiografías recientes, tráelas.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Seguros médicos',
    'Trabajamos con reembolso de seguros privados: te entregamos la factura y el informe para que presentes el reclamo a tu aseguradora. No tenemos convenios de pago directo.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Urgencias',
    'Para urgencias dentales (dolor intenso, un golpe o un sangrado que no se detiene) llama al 02 255 0000. En horario de atención te recibimos el mismo día.'
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'Atención a niños',
    'Atendemos a niños desde los 3 años. Un adulto responsable debe acompañarlos durante toda la cita.'
  );
