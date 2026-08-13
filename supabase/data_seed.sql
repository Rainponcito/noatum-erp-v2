-- ==========================================================================
-- NOATUM ERP · Migración de DATOS reales a Postgres — v3 (157 materiales)
-- Ejecutar DESPUES de 1-schema.sql, en el SQL Editor de Supabase.
-- ==========================================================================
--
-- FUENTE: se cruzaron DOS orígenes reales:
--   (a) database.db (SQLite) — 138 materiales sobrevivientes, con todo su
--       historial de movimientos/ejecuciones/preservaciones intacto.
--   (b) 'PLANILLA_PRESERVACIÓN_ACTUALIZADA_05-07-2026...xlsx' (subida por el
--       usuario), hoja 'PROGRAMA DE PRESERVACIÓN', 157 filas (N° 1 a 157) —
--       el origen real antes de que la fusión automática por Item Code/TAG
--       de una sesión anterior borrara 19 filas de database.db.
--
-- VERIFICACIÓN DE CORRESPONDENCIA (antes de dar por buena la fusión de ambas
-- fuentes): se comparó, para los 138 materiales que siguen en database.db, la
-- fila del Excel en la misma posición (N°=X <-> id antiguo IT-000X). Las 138
-- descripciones coinciden EXACTO, sin una sola diferencia. Eso confirma que
-- el Excel es el origen real y que la posición N°=X del Excel corresponde al
-- material que tenía id=IT-000X antes de la fusión.
--
-- LAS 19 FILAS RECUPERADAS (antes IT-0020, IT-0027-31, IT-0033-35, IT-0037-41,
-- IT-0089, IT-0104, IT-0132, IT-0136, IT-0137) — datos reales del Excel, no
-- inventados. Reciben codigoNoatum NTM-000139 a NTM-000157 (siguiente en la
-- secuencia; no se renumeran los 138 ya existentes para no romper referencias)
-- y un UUID nuevo cada una. Campos derivados con reglas verificadas contra los
-- 138 existentes (no supuestas):
--   - estado/tipoResguardo/frecuencia: si Excel 'TIPO DE RESGUARDO' = 'Entregado'
--     -> estado='Entregado', tipoResguardo=NULL, frecuencia='' (así en 19/19 de
--     los casos ya existentes con ese valor). En caso contrario -> estado='Activo',
--     tipoResguardo=valor del Excel, frecuencia='MENSUAL' (117/117 casos ya
--     existentes con 30 días en el Excel mapean a 'MENSUAL').
--   - guia = texto del N° de guía del Excel (regla exacta, 138/138 sin excepción).
--   - unidad='UN', ubicacion='BODEGA A - RACK 01': el Excel no trae estas dos
--     columnas. unidad es 'UN' en el 100% de los 138 existentes. ubicacion es
--     'BODEGA A - RACK 01' en el 100% de los materiales 'Activo', y es también
--     el valor real de los materiales HERMANOS de estos 19 que sí sobrevivieron
--     (ej. 'Tuberías de operación 4/6', 'Switch trifasico...HORIZONTAL 1/4' y
--     'BU-23: BUTTERFLY HP 150#...' ya están en BODEGA A - RACK 01). Es la mejor
--     estimación posible con los datos disponibles — si tenés la ubicación real
--     de estos 19, decímela y la corrijo con UPDATE.
--   - observaciones='ENTREGADO' cuando estado='Entregado' (19/22 casos ya
--     existentes), '' en caso contrario.
--   - ordenCompra=NULL (0/138 de los existentes tiene valor, nunca se usó).
--
-- RESUMEN
--   Total materiales en el origen (Excel, N° 1 a 157): 157
--   Total insertado en items: 157
--   Filas de items excluidas: 0
-- ==========================================================================

-- usuarios: 1 filas
INSERT INTO public.usuarios (username, name, role, password, avatar) VALUES
  ('admin', 'Administrador', 'admin', 'admin123', '/uploads/usuarios/admin/avatar_1783872855828.jpeg')
ON CONFLICT (username) DO NOTHING;

-- catalogos: 53 filas
INSERT INTO public.catalogos (categoria, valor) VALUES
  ('proveedores', 'ALFA LAVAL'),
  ('proveedores', 'ARELEC'),
  ('proveedores', 'BEEPROJECT'),
  ('proveedores', 'BIMEX'),
  ('proveedores', 'BOSCH'),
  ('proveedores', 'ENDRESS+HAUSER'),
  ('proveedores', 'FAST PACK'),
  ('proveedores', 'FLOWSERVE SA'),
  ('proveedores', 'HONEYWELL'),
  ('proveedores', 'ITT'),
  ('proveedores', 'KONECRANES'),
  ('proveedores', 'KSB SA.'),
  ('proveedores', 'PRECISION'),
  ('proveedores', 'REINIKE'),
  ('proveedores', 'RHONA'),
  ('proveedores', 'SONEPAR CHILE S.A'),
  ('proveedores', 'Sin especificar'),
  ('custodios', 'Noatum'),
  ('custodios', 'Syncore'),
  ('ubicaciones', 'BODEGA A - RACK 01'),
  ('ubicaciones', 'BODEGA A - RACK 02'),
  ('ubicaciones', 'BODEGA B - PISO'),
  ('ubicaciones', 'PATIO EXTERIOR'),
  ('ubicaciones', 'CONTENEDOR 01'),
  ('unidades', 'UN'),
  ('unidades', 'KG'),
  ('unidades', 'M'),
  ('unidades', 'M2'),
  ('unidades', 'M3'),
  ('unidades', 'LT'),
  ('unidades', 'GL'),
  ('unidades', 'CJ'),
  ('unidades', 'PZA'),
  ('unidades', 'SET'),
  ('unidades', 'PAR'),
  ('unidades', 'ROLLO'),
  ('unidades', 'PALLET'),
  ('tiposResguardo', 'Control de inventario'),
  ('tiposResguardo', 'Revisión de embalaje y rotulado'),
  ('tiposResguardo', 'ROTULADO'),
  ('tiposResguardo', 'PRESERVADO'),
  ('tiposResguardo', 'TAPADO'),
  ('tiposResguardo', 'INTERIOR'),
  ('tiposResguardo', 'EXTERIOR'),
  ('tiposResguardo', 'FILM STRETCH'),
  ('tiposResguardo', 'CAJA ORIGINAL'),
  ('tiposResguardo', 'CONTENEDOR'),
  ('tiposResguardo', 'OTRO'),
  ('turnos', 'A'),
  ('turnos', 'B'),
  ('estadosCheck', 'OK'),
  ('estadosCheck', 'Con Observación'),
  ('estadosCheck', 'Pendiente')
ON CONFLICT DO NOTHING;

-- items: 157 filas
INSERT INTO public.items ("id", "codigoNoatum", "descripcion", "proveedor", "tag", "itemCode", "unidad", "ubicacion", "custodia", "estado", "tipoResguardo", "frecuencia", "guia", "ordenCompra", "observaciones", "fotoCount") VALUES
  ('6dff36f8-b699-4f56-95f0-7397e7efd904', 'NTM-000001', 'Anchor plates', 'BOSCH', '8-738-675-275', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '6605038', '', 'ENTREGADO', 0),
  ('397ce939-aaa1-4891-b65f-49a8e1484379', 'NTM-000002', 'Anchor bolts', 'BOSCH', '8-734-918-701_1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '6605038', '', '', 0),
  ('833fb3d8-a49f-4ef9-a94d-360636f7465d', 'NTM-000003', 'Injection mortar', 'BOSCH', '8-734-918-701_2', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '6605038', '', '', 0),
  ('5901245b-300b-4966-87d4-a5b8a4e1c1e3', 'NTM-000004', 'Vibration damper strips D.001', 'BOSCH', '8-738-645-761_1', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '6605038', '', 'ENTREGADO', 0),
  ('afdd0905-f967-4da5-b56c-6c1ed47a83f9', 'NTM-000005', 'Vibration damper strips D.002', 'BOSCH', '8-738-645-761_2', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '6605038', '', 'ENTREGADO', 0),
  ('7b728eff-a3a3-4421-ba26-510b939bddaf', 'NTM-000006', 'Vibration damper strips D.003', 'BOSCH', '', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '6605038', '', 'ENTREGADO', 0),
  ('473dfc03-257b-435a-b92b-3b3b93a695e9', 'NTM-000007', 'Vibration damper strips D.004', 'BOSCH', '8-738-645-761_4', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '6605038', '', 'ENTREGADO', 0),
  ('7481c451-2f56-4d6c-a52d-413cf9e176fd', 'NTM-000008', 'Intercambiador de Calor 1', 'ALFA LAVAL', '2962-HEX-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '11953', '', '', 0),
  ('0b89c0fa-b074-43fa-b7ba-6f689802897a', 'NTM-000009', 'Intercambiador de Calor 2', 'ALFA LAVAL', '2962-HEX-0002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '11953', '', '', 0),
  ('e9311895-7c25-4b7f-b571-49eb2d909b17', 'NTM-000010', 'Intercambiador de Calor 3', 'ALFA LAVAL', '2952-HEX-0003', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '11953', '', '', 0),
  ('c1c94d1a-afea-43c1-bf3c-2d2114209d39', 'NTM-000011', 'SENSOR PRM P. AIR LGW50 A2P', 'BOSCH', 'SPARE-8-734-955-964', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('01ad7cbc-db22-425c-95a4-09376df6f91e', 'NTM-000012', 'FUSE RC-SUPPRESSOR F. DILA + DILM 230VAC', 'BOSCH', 'SPARE-8-734-973-470', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('f60cffa4-d3fb-4605-9fed-14ce4e1d4170', 'NTM-000013', 'SENSOR MOTOR SPEED WEISHAUPT W-FM200 ANB', 'BOSCH', 'SPARE-8-734-969-832', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('96a3e207-d950-4518-8cab-1789d4d6fe18', 'NTM-000014', 'MOTOR SERVO SQM48.697 A9 35NM', 'BOSCH', 'SPARE-8-734-970-902', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('e554ad64-e373-4916-81f2-66ec70666184', 'NTM-000015', 'Actuador Skp 15.004E', 'BOSCH', 'SPARE-8-734-927-826', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('02b98ef1-1b58-41ca-beaf-c024c7cd7d4a', 'NTM-000016', 'VALVULA MAGNETICA SV-D 507 RP 3/4 230V IP65', 'BOSCH', 'SPARE-8-738-300-525', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('16c49bd2-2329-4732-9ad0-4add34417833', 'NTM-000017', 'MOTOR SERVO SQM48.497 B9 20NM', 'BOSCH', 'SPARE-8-734-966-694', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('933c980b-bfe2-435a-85ee-fffc8145f959', 'NTM-000018', 'MOTOR SERVO SQM45.291 B9 _3NM', 'BOSCH', 'SPARE-8-734-975-963', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('11fd200c-78e4-4fbd-b3bd-6f260d6db54e', 'NTM-000019', 'TRANSFORMADOR DE INCENDIO Z20 140E12', 'BOSCH', 'SPARE-8-734-957-704', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('03f29c05-17da-4f4f-ba13-1496ce167b7c', 'NTM-000020', 'ADMIN. DE QUEMADOR W-FM200 230V - V05.10', 'BOSCH', 'SPARE-8-738-300-514', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('00f3829d-8a83-4e1c-8b2d-c000e7b90b2e', 'NTM-000021', 'COMFORTPANEL-TP1200 WITH PROGRAMMING', 'BOSCH', 'SPARE-8-738-629-138', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', '', '', 0),
  ('b55c49f7-6a13-4cf3-8556-bc8297eac5a8', 'NTM-000022', 'CALDERA', 'BOSCH', '2963-BOH-0001', '', 'UN', 'BODEGA B - PISO', 'Syncore', 'Entregado', NULL, '', '836160 // 1314314 ADUANA', '', 'ENTREGADO', 0),
  ('ad68f0a4-7d36-4790-820d-3871f4ea3374', 'NTM-000023', 'Intercambiador de Calor 4', 'ALFA LAVAL', '2962-HEX-0004', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '40812', '', 'APERTURA PROGRAMADA ', 0),
  ('56fb5cc6-14f8-4206-8e1f-28bd7a562a58', 'NTM-000024', 'Intercambiador de Calor 5', 'ALFA LAVAL', '2962-HEX-0005', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '40812', '', 'APERTURA PROGRAMADA ', 0),
  ('2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'NTM-000025', 'Tuberías de operación 4/6', 'BIMEX', '2941-SWD-30', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', 'Revisión de embalaje y rotulado', 'MENSUAL', '5336', '', '', 0),
  ('a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', 'NTM-000026', 'Switch trifasico de desconexion HORIZONTAL 1/4', 'BIMEX', '2941-SWD-30%', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', '', 'ENTREGADO', 0),
  ('80990d9e-8a59-4636-a917-d15447f26865', 'NTM-000027', 'BUTTERFLY 150# DI, LUG 316 BUNA HNDL OP 4"', 'KSB SA.', '5309372', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', '', '', 0),
  ('648174dc-bd87-4bf5-8c23-d9a73ab6d613', 'NTM-000028', 'Subestracion electrica', 'ARELEC', '2966-ERM-001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5005', '', 'ENTREGADO', 0),
  ('ab3a210d-383a-49bb-89e8-1b3454b5b82d', 'NTM-000029', 'BALL 300# RF DUPLEX 4A, RP FS HNDL OP (A890 GR. 4A 2205 ASTO PTFE RF PALANCA LINUO 4")', 'FAST PACK', '2962-BU-4" /', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '41969', '', '', 0),
  ('6e0306c8-d73b-41df-9759-d67412b80fdf', 'NTM-000030', 'BU-23: BUTTERFLY HP 150# SS, LUG GR OP (A890 4A ASTO A182 F51 FCI70.2-2006 CL IV 300 LUG RF RE 24")', 'FAST PACK', '2962- BU-24"', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '41969', '', '', 0),
  ('eb0e5efc-34b4-4016-9880-831dacaa9f4f', 'NTM-000031', 'FLUE GAS HEAT EXCHANGER 1', 'BOSCH', '8-734-919-276_001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '6605039', '', 'ENTREGADO', 0),
  ('b3fb077a-baa4-4da4-be89-80d2507dcb2a', 'NTM-000032', 'FLUE GAS HEAT EXCHANGER 2', 'BOSCH', '8-734-919-276_002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '6605039', '', 'ENTREGADO', 0),
  ('c4493361-bae3-46d7-974e-c2255b158276', 'NTM-000033', 'FLUE GAS HEAT EXCHANGER 3', 'BOSCH', '8-734-919-276_003', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '6605039', '', 'ENTREGADO', 0),
  ('084b59be-bc66-40c4-8bfd-f89ab28f0218', 'NTM-000034', 'FLUE GAS HEAT EXCHANGER 4', 'BOSCH', '8-734-919-276_004', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '6605039', '', 'ENTREGADO', 0),
  ('ceae5bae-da87-4e6b-a501-6d1374bb25c7', 'NTM-000035', 'MOTOR ELECTRICO BOMBA BOOSTER', 'ITT', '2962-PUF-0001-MTR1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '112029', '', 'ENTREGADO', 0),
  ('2c90bb77-342a-4be6-b500-b8690532f837', 'NTM-000036', 'MOTOR ELECTRICO BOMBA BOOSTER', 'ITT', '2962-PUF-0002-MTR1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '112032', '', 'ENTREGADO', 0),
  ('9ef17fff-6b19-446d-824d-b7e54c64e2f4', 'NTM-000037', 'MOTOR ELECTRICO BOMBA BOOSTER', 'ITT', '2962-PUF-0003-MTR1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '112030', '', 'ENTREGADO', 0),
  ('c1499e22-4266-46a0-b526-e07b82a03a6b', 'NTM-000038', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-065A', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('bbb83512-654d-4c80-baed-e79431c675ea', 'NTM-000039', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-065B', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('e8de4f0f-8fa4-4357-bdd6-8038c3759dc9', 'NTM-000040', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-066A', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('dacd324f-d784-4538-91e3-bbb0dc8d17ec', 'NTM-000041', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-066B', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('6ef9acf5-ceab-4282-8a17-c8d29d3dc1cb', 'NTM-000042', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-072', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('c2e8f4bf-9682-435f-965f-59340dda9b28', 'NTM-000043', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-073', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('12f6100c-15e6-47f1-9b1c-29aa62762f36', 'NTM-000044', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-074', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('0f7c5d92-de48-4d15-a9cd-2e09cc1339ca', 'NTM-000045', 'TRANSMISOR DE PRESION DIGITAL', 'ENDRESS+HAUSER', '2963-PIT-079', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062775', '', '', 0),
  ('753124de-8c31-4e41-8888-ae7fa7011a75', 'NTM-000046', 'MANOMETRO INDUSTRIAL', 'ENDRESS+HAUSER', '2963-PI-151', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062785', '', '', 0),
  ('d3d6a82c-8691-427c-b6a4-bf00add5a3cb', 'NTM-000047', 'MANOMETRO INDUSTRIAL', 'ENDRESS+HAUSER', '2963-PI-152', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062785', '', '', 0),
  ('dfd39fdb-5a2d-4e88-883f-7f7b381b1b08', 'NTM-000048', 'MANOMETRO INDUSTRIAL', 'ENDRESS+HAUSER', '2963-PI-153', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062785', '', '', 0),
  ('fe28ee6f-90b4-4a0d-86b8-1534b2656768', 'NTM-000049', 'MANOMETRO INDUSTRIAL', 'ENDRESS+HAUSER', '2963-PI-154', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062785', '', '', 0),
  ('17e4ba6d-9ec2-4a7f-8e42-e7703adb38a2', 'NTM-000050', 'MEDIDOR DE TEMPERATURA', 'ENDRESS+HAUSER', '2965-LIT-100', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062785', '', '', 0),
  ('404de0b2-ac41-4ce6-b51c-36218cd67cfe', 'NTM-000051', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2962-TT-060-E', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('13bae5d8-9847-490a-b743-fb4b9eb14039', 'NTM-000052', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2963-TT-061-A', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('b6800d0d-5295-4297-be6e-49371aa30e50', 'NTM-000053', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2963-TT-061-B', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('69f6b71d-444a-4f88-b4cf-80aca7f6c99e', 'NTM-000054', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2963-TT-061-C', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('7e43caa4-e8ae-4766-9894-d3da8797252b', 'NTM-000055', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2963-TT-061-D', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('5674c4ac-f1ea-4c2b-9563-8fac36f5000a', 'NTM-000056', 'SENSOR DE NIVEL', 'ENDRESS+HAUSER', '2963-TT-061-E', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('66844b65-e5dc-4586-b79e-73cf34e9f59f', 'NTM-000057', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', 'FLOWSERVE SA', '2963-PUF-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '24170', '', 'ENTREGADO', 0),
  ('ef068ee3-825a-41ae-b65a-a607fee01d2d', 'NTM-000058', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', 'FLOWSERVE SA', '2963-PUF-0002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '24170', '', 'ENTREGADO', 0),
  ('a78e9350-fba3-4f76-b3c9-b684c2d99cc6', 'NTM-000059', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', 'FLOWSERVE SA', '2963-PUF-0003', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '24170', '', 'ENTREGADO', 0),
  ('8692960c-57c6-41fc-9cc2-11a75a322653', 'NTM-000060', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', 'FLOWSERVE SA', '2963-PUF-0004', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '24170', '', 'ENTREGADO', 0),
  ('14438ed1-d992-49d1-9e54-e283b662ac3a', 'NTM-000061', 'TECLE MONORRIEL', 'KONECRANES', '2962-HOM-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '33261', '', '', 0),
  ('bea1ce2d-f8cb-4a0b-b8a5-4eb035ab68ca', 'NTM-000062', 'TECLE MONORRIEL', 'KONECRANES', '2962-HOM-0002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '33261', '', '', 0),
  ('3713d3b3-8a0e-4689-b0d3-2a13af2bf3be', 'NTM-000063', 'SALA ELECTRICA', 'PRECISION', '2966-ERM-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '26754', '', 'FMR S-0084', 0),
  ('25f984d3-dba4-426d-b0b3-c633e53c1807', 'NTM-000064', 'SALA ELECTRICA', 'PRECISION', '2966-ERM-0002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '26754', '', 'FMR S-0084', 0),
  ('018e1536-f3ff-44a7-b90c-04722fa5234d', 'NTM-000065', 'MOTOR  ELECTRICO BOMBA SUMIDERO', 'FLOWSERVE SA', '2967-PUF-0001-MTR1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '24280', '', '', 0),
  ('62a514f5-9b8c-4019-b39a-d9231e3c4bd0', 'NTM-000066', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-086', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('ee2112d5-b01e-40e9-bad8-ed19ca6add4b', 'NTM-000067', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-091', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('1cac78b0-e420-4338-8d55-af736705d2e4', 'NTM-000068', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-093', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('9558d128-1ddd-40d4-b427-aeb21a42dfec', 'NTM-000069', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-087', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('62f17211-6890-4d76-af4a-7b1bb9f80e19', 'NTM-000070', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-080', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('30e5190b-d3d9-4443-9596-8f8f76b51c04', 'NTM-000071', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2963-PIT-094', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('6422df35-be9a-401c-95e7-494841c0d8a3', 'NTM-000072', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-036', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('36b17d47-b46a-437c-890d-3a25ac953572', 'NTM-000073', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-037', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('8c6e5ad2-e873-404a-869b-c5ddd9c172b8', 'NTM-000074', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-038', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('ef4e495c-5cfe-4929-85d6-2fbb53f9b7e7', 'NTM-000075', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-039', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('bcd39a50-0bd3-4e11-bfc2-3147f2950c27', 'NTM-000076', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-029', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('92e9f305-0745-4539-9c40-7be995d9ba5e', 'NTM-000077', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', '2962-PI-035', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('7688af81-f3e5-412d-ab31-2085cae82c73', 'NTM-000078', 'INDICADOR DE PRESION (SIN FLANJE)', 'ENDRESS+HAUSER', '2963-PI-150', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('d30c45b2-6e00-4990-8868-aa491841030f', 'NTM-000079', 'INDICADOR DE PRESION (SIN FLANJE)', 'ENDRESS+HAUSER', '2964-PI-001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('182d76f4-eb43-4a02-92d2-a371f7553af1', 'NTM-000080', 'TRANSMISOR INDICADOR DE TEMPERATURA', 'ENDRESS+HAUSER', '2962-TIT-033', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('aa8830ae-632b-42d1-a027-7c4d3a948c93', 'NTM-000081', 'TRANSMISOR INDICADOR DE TEMPERATURA', 'ENDRESS+HAUSER', '2962-TIT-041A', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('ba31f120-4306-4a09-935c-ba6c440ceffa', 'NTM-000082', 'TRANSMISOR INDICADOR DE TEMPERATURA', 'ENDRESS+HAUSER', '2962-TIT-041B', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('9005be76-0416-4466-aca8-5bd27717ca76', 'NTM-000083', 'TRANSMISOR INDICADOR DE TEMPERATURA', 'ENDRESS+HAUSER', '2962-TIT-041C', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('76cbfc3c-6098-4a2b-8cf1-25e38f2c79fa', 'NTM-000084', 'TRANSMISOR TEMPERATURA', 'ENDRESS+HAUSER', '2962-TT-060A', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('84026450-9241-4e43-ada3-eae7a3f433fd', 'NTM-000085', 'TRANSMISOR TEMPERATURA', 'ENDRESS+HAUSER', '2962-TT-060B', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('bf3a192f-022c-4fff-8430-04ee42d2d794', 'NTM-000086', 'TRANSMISOR TEMPERATURA', 'ENDRESS+HAUSER', '2962-TT-060C', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('a9cf2ddc-0056-437a-a6c8-a65b66c47800', 'NTM-000087', 'TRANSMISOR TEMPERATURA', 'ENDRESS+HAUSER', '2962-TT-060D', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('9c72ee48-2d47-4c3d-bcef-754cf28de4ff', 'NTM-000088', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-006', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('e831ef08-139d-40a2-9a1f-12b504e1d81b', 'NTM-000089', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-012', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('94b2fe89-bada-4f62-924d-03f30e77823c', 'NTM-000090', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-013', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('77dd3fb1-8c43-4eba-9489-6e8e7c1a4877', 'NTM-000091', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-018', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('ecd6ef21-ffad-4542-80c0-125174749d07', 'NTM-000092', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-019', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('83be2e29-10a8-4deb-9e72-40a50b65f2ef', 'NTM-000093', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-030', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('0a94f7ac-029e-44a5-bdd1-ec3788051c26', 'NTM-000094', 'TRANSMISOR INDICADOR DE PRESION', 'ENDRESS+HAUSER', '2962-PIT-040', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('98b4defe-aac9-4b7e-80e3-c3d4bd6f6915', 'NTM-000095', 'SENSOR DE PRESION ELECTRONICO', 'ENDRESS+HAUSER', '2965-PSL-105', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('7081ee16-65ad-4182-961a-44a295ca8f92', 'NTM-000096', 'SENSOR DE PRESION ELECTRONICO', 'ENDRESS+HAUSER', '2965-PSL-104', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('75721c34-a69e-45f1-8212-fb37a3d7b049', 'NTM-000097', 'INTERRUPTOR DE NIVEL Y FLOTADOR', 'ENDRESS+HAUSER', '2967-LSL-110', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', '', '', 0),
  ('b5700a54-72e6-4ab0-a166-a8f8ac9ccabe', 'NTM-000098', 'MANOMETRO DE PRESION', 'ENDRESS+HAUSER', '2962-PI-059', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063253', '', '', 0),
  ('bf2190cc-11ed-46d2-a9be-9e685de8bb54', 'NTM-000099', 'LIP SEAL LOWER', 'SONEPAR CHILE S.A', '6920495', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('dd887624-0923-4f0f-8f9f-d0e7ba865f9e', 'NTM-000100', 'GASKET IN PELLER', 'SONEPAR CHILE S.A', '7892263', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('87eb97e8-7a26-4616-b09b-025f3ead1dd8', 'NTM-000101', 'O-RING', 'SONEPAR CHILE S.A', '9500020', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('e9cc35e9-85a8-47cf-947d-e3a9aad660da', 'NTM-000102', 'GASKET FLANGE 3" 150MM', 'SONEPAR CHILE S.A', '60669876', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('27b030ca-7741-4033-9c64-803523371e61', 'NTM-000103', 'GASKET REAL COVER', 'SONEPAR CHILE S.A', '7892507', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('a8e7b770-dace-40cd-a44b-a26b059c326b', 'NTM-000104', 'LIP SEAL', 'SONEPAR CHILE S.A', '6060990', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('50d33e8f-6f0b-47da-bc57-276f91ea13fa', 'NTM-000105', 'MANOMETRO', 'ENDRESS+HAUSER', 'SPARE-71720615-4', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063210', '', '', 0),
  ('1cc5e32b-b39b-4bcf-8db2-e632fac4f91e', 'NTM-000106', 'MANOMETRO', 'ENDRESS+HAUSER', 'SPARE-71720615-1', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063210', '', '', 0),
  ('1377464b-f46a-4657-ba18-d5f4e371229a', 'NTM-000107', 'MANOMETRO', 'ENDRESS+HAUSER', '71720615-3', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063210', '', '', 0),
  ('54cce9eb-b64a-4b81-a002-826401cc7d49', 'NTM-000108', 'MANOMETRO', 'ENDRESS+HAUSER', '71720615-5', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063210', '', '', 0),
  ('b0b7d55b-a80d-4355-9799-536c3e90c097', 'NTM-000109', 'ELECTRONICS PMX PANTALLA', 'ENDRESS+HAUSER', 'XPP0018-1040/0', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063211', '', '', 0),
  ('9d9bf323-abdd-495c-b319-071ffc8e529a', 'NTM-000110', 'MODULO DISPLAY', 'ENDRESS+HAUSER', 'SPARE-XPD0031-1020', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063211', '', '', 0),
  ('ca44054d-86d1-4e1b-ac5a-f80dec1e9783', 'NTM-000111', 'MODULO ELECTRONICO', 'ENDRESS+HAUSER', 'SPARE-XP-00027-1035', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063211', '', '', 0),
  ('666f86a5-1ee1-4d43-9785-c8aa45b5c799', 'NTM-000112', 'MANOMETRO', 'ENDRESS+HAUSER', '2965-PI-103', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20063210', '', '', 0),
  ('44310262-c60e-4ceb-b0f5-8c2d3011901a', 'NTM-000113', 'SELLO INDUSTRIAL ALTO REND.', 'SONEPAR CHILE S.A', '2406726', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('1c039a87-a0dc-4846-b5b9-1d96c6866e87', 'NTM-000114', 'EMPAQUETADURA IND.', 'SONEPAR CHILE S.A', '2406727', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('5d510ee6-632a-45d2-924d-be511ec6ab47', 'NTM-000115', 'MATERIAL DE JUNTA', 'SONEPAR CHILE S.A', '2406728', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('4a48ecb5-c75a-4009-b35e-ecca43fbb1d4', 'NTM-000116', 'OPERATOR WORKSTATION', 'SONEPAR CHILE S.A', '2966-OP-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('e029b01d-81a0-4d8d-a199-afa9b7e5c860', 'NTM-000117', 'ENGINERING WORKSTATION', 'SONEPAR CHILE S.A', '2966-EN-0001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', '', '', 0),
  ('85cf1ac1-f007-4d16-8405-cff521897864', 'NTM-000118', 'TRANSMISOR DE PRESION', 'Sin especificar', '25411058', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '', '', '', 0),
  ('3857e29a-acf8-4119-bdc7-a6c03433131d', 'NTM-000119', 'TRANSMISOR UNIVERSAL', 'ENDRESS+HAUSER', '2962-FIT-028', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '', '', '', 0),
  ('4778ae04-637f-4c36-a667-fdb69dbf5306', 'NTM-000120', 'TRANSMISOR UNIVERSAL', 'ENDRESS+HAUSER', '2963-FIT-095', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '', '', '', 0),
  ('26eed5c5-7787-4397-85f2-7910f5838029', 'NTM-000121', 'CABLE 20', 'ENDRESS+HAUSER', '', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '', '', '', 0),
  ('d43384f6-0996-4a23-8df5-daa68a3c89b9', 'NTM-000122', 'KIT MONTAJE TUBERIA', 'ENDRESS+HAUSER', '', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '', '', '', 0),
  ('4e26b1fa-706e-446b-9418-3fdd88a57fe3', 'NTM-000123', 'CONTROL PROCESSOR CPM EDGE 900', 'HONEYWELL', 'SPARE-000172-001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('a16c18d6-f013-427b-9477-bbd6eb020418', 'NTM-000124', 'DIGITAL INPUT, 24 VDC, 32 CHANENEL', 'HONEYWELL', 'SPARE-000172-002', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('045f6d3d-939d-4d73-9b04-3da1ea5428dd', 'NTM-000125', 'DIGITAL OUPUT, 24 VDC, 32 CHANENEL', 'HONEYWELL', 'SPARE-000172-003', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('a10ea314-d123-4f32-845b-1153a193c37c', 'NTM-000126', 'POWER SUPPLY AC/DC NON SIL', 'HONEYWELL', 'SPARE-000172-004', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('a8dbcefd-c257-4428-9214-663df8d8ba25', 'NTM-000127', 'UIO IOM', 'HONEYWELL', 'SPARE-000172-005', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('ed4ede8c-c434-4821-9b96-37aaeca6f2b2', 'NTM-000128', 'INDUSTRIAL 10/100 BASET (X) TO 100 BASEFX M', 'HONEYWELL', 'SPARE-000172-006', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('5a569695-147a-40ab-bd66-75a544b1c557', 'NTM-000129', 'COUPLING VERTICAL, CONDUIT, THREADED 1/2" INNER, HIGH-STRENTH BRONZE', 'SONEPAR CHILE S.A', '622300001LP', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('13187bce-ba84-475c-8c83-5e1bcd12d7dd', 'NTM-000130', 'TERMINAL, AIR POINT, LIGHTING PROTECTION, COPPER', 'SONEPAR CHILE S.A', '615800611LP', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('dc72a5cd-673b-44d1-9e0e-aa97d03eee6e', 'NTM-000131', 'TERMINAL EXTENSION, AIR POINT, LIGHTNING PROTECTION COPPER', 'SONEPAR CHILE S.A', '615800612LP', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('33024fa1-28d2-4d80-b76a-e1563af587b5', 'NTM-000132', 'TOROIDES', 'PRECISION', '2966-ERM-001/0113', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('0ec7dfa4-89a9-41a2-b4bb-90a5120facc4', 'NTM-000133', 'EXTINTORES DE CO2 DE 10 KG CON RUEDAS', 'PRECISION', '2966-ERM-001/0114', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('8042a79b-204b-437c-99b5-e560954e72f4', 'NTM-000134', 'KIT SOPORTACIONES DUCTERIA HVAC N°1', 'PRECISION', '2966-ERM-001/0129', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('ba9895f1-3098-4437-b3ec-102b60c4ae21', 'NTM-000135', 'KIT SOPORTACIONES DUCTERIA HVAC N°2', 'PRECISION', '2966-ERM-001/0130', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('169f09b2-31e2-433d-a23c-a5430ba7eca6', 'NTM-000136', 'JUEGO DE LLAVES', 'PRECISION', '2966-ERM-001/0131', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('b401ad6e-f26c-46a7-8552-3498b5a4747b', 'NTM-000137', 'PLACA DE IDENTIFICACION', 'PRECISION', '2966-ERM-001/0132', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '28909', '', '', 0),
  ('78632100-24ea-4276-9347-03ef20e1dc2e', 'NTM-000138', 'TABLERO DE TERRENO 40/231-VAC', 'RHONA', '2963-PNE-001', '', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '', '', '', 0),
  ('51fc8d61-7b26-4496-8707-50ec00fb24f9', 'NTM-000139', 'VALVULA DE GAS DOBLE VGD40', 'BOSCH', NULL, 'SPARE-8-734-927-826', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '833559', NULL, '', 0),
  ('8c3d539b-e112-497a-be12-a253f3e10e3e', 'NTM-000140', 'Tuberías de operación 5/6', 'BIMEX', NULL, '2941-SWD-30', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', NULL, 'ENTREGADO', 0),
  ('073bd6ab-63fa-4a4d-9d91-7f3d0db65873', 'NTM-000141', 'Tuberías de operación 6/6', 'BIMEX', NULL, '2941-SWD-30', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', NULL, 'ENTREGADO', 0),
  ('896bbc2b-554d-4521-a956-6e2ab1916836', 'NTM-000142', 'Switch trifasico de desconexion vertical 1/6', 'BIMEX', NULL, '2941-SWD-30', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '5336', NULL, '', 0),
  ('a453b3cb-7d78-4f8b-835f-d24dc69f8101', 'NTM-000143', 'Switch trifasico de desconexion vertical 2/6', 'BIMEX', NULL, '2941-SWD-30', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '5336', NULL, '', 0),
  ('990a9b3a-fdc4-49d5-8471-493fa65dfb56', 'NTM-000144', 'Switch trifasico de desconexion vertical 3/6', 'BIMEX', NULL, '2941-SWD-30', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '5336', NULL, '', 0),
  ('21079134-2953-4d6d-873f-a2336cd1b6c7', 'NTM-000145', 'Switch trifasico de desconexion HORIZONTAL 2/4', 'BIMEX', NULL, '2941-SWD-30%', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', NULL, 'ENTREGADO', 0),
  ('fe9c315b-8326-4458-a765-ef91e097bdf4', 'NTM-000146', 'Switch trifasico de desconexion HORIZONTAL 3/4', 'BIMEX', NULL, '2941-SWD-30%', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', NULL, 'ENTREGADO', 0),
  ('d9b83b63-507d-4f1d-98f1-62db636b1f15', 'NTM-000147', 'Switch trifasico de desconexion HORIZONTAL 4/4', 'BIMEX', NULL, '2941-SWD-30%', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Entregado', NULL, '', '5336', NULL, 'ENTREGADO', 0),
  ('84ead29b-c56a-42ca-b737-d8ae059ce6ec', 'NTM-000148', 'BUTTERFLY TRIPLE 150# LUG STL GO ANSI 8"', 'KSB SA.', NULL, '5309372', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', NULL, '', 0),
  ('1d980bda-7e7f-46c9-80f6-aa00ddde1e54', 'NTM-000149', 'BUTTERFLY TRIPLE 150# LUG STL GO ANSI 16"', 'KSB SA.', NULL, '5309372', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', NULL, '', 0),
  ('55d91e57-b4cf-4f40-af80-fdb0e0036ee3', 'NTM-000150', 'BUTTERFLY TRIPLE 150# LUG STL GO ANSI 18"', 'KSB SA.', NULL, '5309372', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', NULL, '', 0),
  ('962dc3fc-ba28-4355-9d6e-bc4982c17691', 'NTM-000151', 'BUTTERFLY TRIPLE 300# LUG STL GO ANSI 24"', 'KSB SA.', NULL, '5309372', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', NULL, '', 0),
  ('2a670838-3dc3-4c95-a33b-3daeb14d349a', 'NTM-000152', 'BU-23: BUTTERFLY HP 300# SS, LUG GR OP 14"', 'KSB SA.', NULL, '5309372', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Revisión de embalaje y rotulado', 'MENSUAL', '41968', NULL, '', 0),
  ('3a706eb0-98f2-4c4f-98bb-c4d260cfaf5f', 'NTM-000153', 'INDICADOR DE PRESION (MANOMETRO)', 'ENDRESS+HAUSER', NULL, '2962-PI-038', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', NULL, '', 0),
  ('a1ff63e9-312e-4e05-9611-c871e32c6310', 'NTM-000154', 'TRANSMISOR INDICADOR DE PRESION ', 'ENDRESS+HAUSER', NULL, '2962-PIT-006', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '20062772', NULL, '', 0),
  ('e1165b53-26a6-4264-a80d-e5b4b4bd2bd1', 'NTM-000155', 'O-RING', 'SONEPAR CHILE S.A', NULL, '2406728', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', '1809821', NULL, '', 0),
  ('a437d948-a897-4b72-b909-917ccea3d950', 'NTM-000156', 'TRANSMISOR DE PRESION', 'N/A', NULL, '25411058', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', NULL, NULL, '', 0),
  ('7d966ed3-960d-4ee3-9fbd-92825028c242', 'NTM-000157', 'KIT RADIO CONTROL', 'N/A', NULL, '2962-HOM-0001', 'UN', 'BODEGA A - RACK 01', 'Noatum', 'Activo', 'Control de inventario', 'MENSUAL', NULL, NULL, '', 0)
ON CONFLICT (id) DO NOTHING;

-- ejecuciones: 77 filas
INSERT INTO public.ejecuciones ("id", "itemId", "descripcionOriginal", "tagOriginal", "fecha", "protocolo", "actividades", "turno", "estadoCheck", "observaciones", "vinculo", "hint", "fotoCount") VALUES
  ('EJ-0001', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', 'Subestracion electrica', '2966-ERM-001', '2026-04-19', 1, '["M"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0002', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', 'MOTOR ELECTRICO BOMBA BOOSTER', '2962-PUF-0001-MTR1', '2026-04-23', 2, '["G","M"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0003', '2c90bb77-342a-4be6-b500-b8690532f837', 'MOTOR ELECTRICO BOMBA BOOSTER', '2962-PUF-0002-MTR1', '2026-04-23', 3, '["G","M"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0004', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', 'MOTOR ELECTRICO BOMBA BOOSTER', '2962-PUF-0003-MTR1', '2026-04-23', 4, '["G","M"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0005', '7481c451-2f56-4d6c-a52d-413cf9e176fd', 'Intercambiador de Calor', '2962-HEX-0001', '2026-04-27', 5, '["R"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0006', '0b89c0fa-b074-43fa-b7ba-6f689802897a', 'Intercambiador de Calor', '2962-HEX-0002 // 03', '2026-04-27', 6, '["R"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0007', NULL, 'Intercambiador de Calor', '2952-HEX-0002 // 03', '2026-04-27', 7, '["R"]', 'B', 'OK', 'Protocolizado', 'Revisar manualmente', 'Uno de los 5 Intercambiadores de Calor (IT-0008 a IT-0010, IT-0024, IT-0025) -- confirmar por TAG HEX-0002/0003.', 0),
  ('EJ-0008', NULL, 'Intercambiador de Calor', '2962-HEX-0004 2962-HEX-0005', '2026-03-30', 8, '["R"]', 'B', 'OK', 'Protocolizado', 'Revisar manualmente', 'Uno de los 5 Intercambiadores de Calor (IT-0008 a IT-0010, IT-0024, IT-0025) -- confirmar por TAG HEX-0004.', 0),
  ('EJ-0009', NULL, 'Intercambiador de Calor', '2962-HEX-0004 2962-HEX-0005', '2026-03-30', 9, '["R"]', 'B', 'OK', 'Protocolizado', 'Revisar manualmente', 'Uno de los 5 Intercambiadores de Calor (IT-0008 a IT-0010, IT-0024, IT-0025) -- confirmar por TAG HEX-0005.', 0),
  ('EJ-0010', '66844b65-e5dc-4586-b79e-73cf34e9f59f', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0001', '2026-04-30', 10, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0011', 'ef068ee3-825a-41ae-b65a-a607fee01d2d', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0002', '2026-04-30', 11, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0012', 'a78e9350-fba3-4f76-b3c9-b684c2d99cc6', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0003', '2026-04-30', 12, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0013', '8692960c-57c6-41fc-9cc2-11a75a322653', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0004', '2026-04-30', 13, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0014', '66844b65-e5dc-4586-b79e-73cf34e9f59f', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0001', '2026-05-04', 14, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0015', 'ef068ee3-825a-41ae-b65a-a607fee01d2d', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0002', '2026-05-04', 15, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0016', 'a78e9350-fba3-4f76-b3c9-b684c2d99cc6', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0003', '2026-05-04', 16, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0017', '8692960c-57c6-41fc-9cc2-11a75a322653', 'BOMBA DE IMPULSION DE AGUA DE CALDERA 10LR-17B', '2963-PUF-0004', '2026-05-04', 17, '["G"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0018', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Tuberías de operación 4/6', '2941-SWD-30', '2026-04-15', 18, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0019', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Tuberías de operación 5/6', '2941-SWD-30', '2026-04-15', 19, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0020', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Tuberías de operación 6/6', '2941-SWD-30', '2026-04-15', 20, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0021', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Switch trifasico de desconexion vertical 1/6', '2941-SWD-30', '2026-04-15', 21, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0022', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', 'Bombas Booster de Refino 1', '2962-PUF-0001-MTR1', '2026-05-05', 22, '[]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0023', '2c90bb77-342a-4be6-b500-b8690532f837', 'Bombas Booster de Refino 2', '2962-PUF-0002-MTR1', '2026-05-05', 23, '[]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0024', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', 'Bombas Booster de Refino 3', '2962-PUF-0003-MTR1', '2026-05-05', 24, '[]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0025', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Switch trifasico de desconexion vertical 2/6', '2941-SWD-30', '2026-04-15', 25, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0026', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Switch trifasico de desconexion vertical 3/6', '2941-SWD-30', '2026-04-15', 26, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0027', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', 'Switch trifasico de desconexion HORIZONTAL 1/4', '2941-SWD-30%', '2026-04-15', 27, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0028', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', 'Switch trifasico de desconexion HORIZONTAL 2/4', '2941-SWD-30%', '2026-04-15', 28, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0029', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', 'Switch trifasico de desconexion HORIZONTAL 3/4', '2941-SWD-30%', '2026-04-15', 29, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0030', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', 'Switch trifasico de desconexion HORIZONTAL 4/4', '2941-SWD-30%', '2026-04-15', 30, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0031', NULL, 'Valvula mariposa triple / Cajón 1', '5309372', '2026-04-29', 31, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0032', NULL, 'Valvula mariposa triple / cajon 18', '5309372', '2026-04-29', 32, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0033', NULL, 'Valvula mariposa triple / cajon 17', '5309372', '2026-04-29', 33, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0034', NULL, 'Valvula mariposa triple / cajon 16', '5309372', '2026-04-29', 34, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0035', NULL, 'Valvula mariposa triple / cajon 13', '5309372', '2026-04-29', 35, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0036', NULL, 'Valvula mariposa triple / cajon 14', '5309372', '2026-04-29', 36, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0037', NULL, 'Valvula mariposa triple / cajon 6', '5309372', '2026-04-29', 37, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0038', NULL, 'Valvula mariposa triple / cajon 5', '5309372', '2026-04-29', 38, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0039', NULL, 'VA MAR HP TRIP ECC CU7DIS / Cajón 2', '5309372', '2026-04-29', 39, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0040', NULL, 'VA MAR HP TRIP ECC CU7DIS cajón 4', '5309372', '2026-04-29', 40, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0041', NULL, 'VA MAR HP TRIP ECC CU7DIS cajón 3', '5309372', '2026-04-29', 41, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0042', NULL, 'VA MAR HP TRIP ECC CU7DIS / Cajón 15', '5309372', '2026-04-29', 42, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0043', NULL, 'VA MAR HP TRIP ECC CU7DIS / Cajón 19', '5309372', '2026-04-29', 43, '["R"]', 'A', 'OK', 'Protocolizado', 'Revisar manualmente', 'Una de las 6 válvulas BUTTERFLY bajo TAG 5309372 (IT-0036 a IT-0041) -- confirmar cuál "cajón" físico corresponde.', 0),
  ('EJ-0044', 'eb0e5efc-34b4-4016-9880-831dacaa9f4f', 'FLUE GAS HEAT EXCHANGER 1', '8-734-919-276_001', '2026-04-30', 44, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0045', 'b3fb077a-baa4-4da4-be89-80d2507dcb2a', 'FLUE GAS HEAT EXCHANGER 2', '8-734-919-276_002', '2026-04-30', 45, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0046', '14438ed1-d992-49d1-9e54-e283b662ac3a', 'TECLE MONORRIEL', '2962-HOM-0001', '2026-04-14', 46, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0047', 'bea1ce2d-f8cb-4a0b-b8a5-4eb035ab68ca', 'TECLE MONORRIEL', '2962-HOM-0002', '2026-04-14', 47, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0048', 'c4493361-bae3-46d7-974e-c2255b158276', 'FLUE GAS HEAT EXCHANGER 3', '8-734-919-276_003', '2026-04-30', 48, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0049', '084b59be-bc66-40c4-8bfd-f89ab28f0218', 'FLUE GAS HEAT EXCHANGER 4', '8-734-919-276_004', '2026-04-30', 49, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0050', '14438ed1-d992-49d1-9e54-e283b662ac3a', 'TECLE MONORRIEL', '2962-HOM-0001', '2026-05-12', 50, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0051', 'bea1ce2d-f8cb-4a0b-b8a5-4eb035ab68ca', 'TECLE MONORRIEL', '2962-HOM-0002', '2026-05-12', 51, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0052', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', 'Sala Electrica', '2966-ERM-001', '2026-04-21', 52, '[]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0053', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', 'Sala Electrica', '2966-ERM-001', '2026-05-19', 53, '[]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0054', NULL, 'Subestacion', '2966-USS-0001', '2026-05-19', 54, '["R"]', 'B', 'OK', 'Protocolizado', 'Revisar manualmente', 'Posible candidato: IT-0042 "Subestracion electrica" (TAG 2966-ERM-001) -- el TAG no coincide exacto (USS-0001), confirmar si es el mismo equipo.', 0),
  ('EJ-0055', '018e1536-f3ff-44a7-b90c-04722fa5234d', 'Bomba sumidero', '2967-PUF-0001-MTR1', '2026-05-22', 55, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0056', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', 'Bombas Booster de Refino 1', '2962-PUF-0001-MTR1', '2026-06-06', 56, '[]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0057', '2c90bb77-342a-4be6-b500-b8690532f837', 'Bombas Booster de Refino 2', '2962-PUF-0002-MTR1', '2026-06-06', 57, '[]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0058', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', 'Bombas Booster de Refino 3', '2962-PUF-0003-MTR1', '2026-06-06', 58, '[]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0059', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', 'Subestacion', '2966-ERM-001', '2026-06-06', 59, '[]', 'A', 'OK', 'Protocolizado / Entregado a Syncore FMR S-0139', 'Confirmado', '', 0),
  ('EJ-0060', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', 'Bombas Booster de Refino 1', '2962-PUF-0001-MTR1', '2026-06-09', 60, '[]', 'A', 'OK', 'Protocolizado / Entregado a Syncore FMR S-0152', 'Confirmado', '', 0),
  ('EJ-0061', '2c90bb77-342a-4be6-b500-b8690532f837', 'Bombas Booster de Refino 2', '2962-PUF-0002-MTR1', '2026-06-09', 61, '[]', 'A', 'OK', 'Protocolizado / Entregado a Syncore FMR S-0102', 'Confirmado', '', 0),
  ('EJ-0062', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', 'Bombas Booster de Refino 3', '2962-PUF-0003-MTR1', '2026-06-09', 62, '[]', 'A', 'OK', 'Protocolizado / Entregado a Syncore FMR S-0142', 'Confirmado', '', 0),
  ('EJ-0063', '14438ed1-d992-49d1-9e54-e283b662ac3a', 'TECLE MONORRIEL', '2962-HOM-0001', '2026-06-15', 63, '["R"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0064', 'bea1ce2d-f8cb-4a0b-b8a5-4eb035ab68ca', 'TECLE MONORRIEL', '2962-HOM-0002', '2026-06-15', 64, '["R"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0065', '7481c451-2f56-4d6c-a52d-413cf9e176fd', 'Intercambiador de Calor', '2962-HEX-0001', '2026-05-25', 65, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0066', '0b89c0fa-b074-43fa-b7ba-6f689802897a', 'Intercambiador de Calor', '2962-HEX-0002 ', '2026-05-25', 66, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0067', 'e9311895-7c25-4b7f-b571-49eb2d909b17', 'Intercambiador de Calor', '2952-HEX-0003', '2026-05-25', 67, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0068', 'ad68f0a4-7d36-4790-820d-3871f4ea3374', 'Intercambiador de Calor', '2962-HEX-0004 ', '2026-05-25', 68, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0069', '56fb5cc6-14f8-4206-8e1f-28bd7a562a58', 'Intercambiador de Calor', '2962-HEX-0005', '2026-05-25', 69, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0070', '7481c451-2f56-4d6c-a52d-413cf9e176fd', 'Intercambiador de Calor 1', '2962-HEX-0001', '2026-06-23', 70, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0071', '0b89c0fa-b074-43fa-b7ba-6f689802897a', 'Intercambiador de Calor 2', '2962-HEX-0002 ', '2026-06-23', 71, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0072', 'e9311895-7c25-4b7f-b571-49eb2d909b17', 'Intercambiador de Calor 3', '2952-HEX-0003', '2026-06-23', 72, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0073', 'ad68f0a4-7d36-4790-820d-3871f4ea3374', 'Intercambiador de Calor 4', '2962-HEX-0004 ', '2026-06-23', 73, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0074', '56fb5cc6-14f8-4206-8e1f-28bd7a562a58', 'Intercambiador de Calor 5', '2962-HEX-0005', '2026-06-23', 74, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0075', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Switch trifasico de desconexion vertical 2/6', '2941-SWD-30', '2026-06-17', 75, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0076', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', 'Switch trifasico de desconexion vertical 3/6', '2941-SWD-30', '2026-06-17', 76, '["R"]', 'A', 'OK', 'Protocolizado', 'Confirmado', '', 0),
  ('EJ-0077', '78632100-24ea-4276-9347-03ef20e1dc2e', 'TABLERO DE TERRENO 40/231-VAC', '2963-PNE-0001', '2026-06-29', 77, '["R"]', 'B', 'OK', 'Protocolizado', 'Confirmado', '', 0)
ON CONFLICT (id) DO NOTHING;

-- movimientos: 186 filas
INSERT INTO public.movimientos ("id", "itemId", "fecha", "hora", "fechaHora", "tipo", "cantidad", "usuario", "detalle", "guia", "ordenCompra", "fmr", "pickingTicket", "fotoCount") VALUES
  ('MV-0001', '6dff36f8-b699-4f56-95f0-7397e7efd904', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 24.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0002', '6dff36f8-b699-4f56-95f0-7397e7efd904', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 24.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0003', '397ce939-aaa1-4891-b65f-49a8e1484379', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 145.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0004', '833fb3d8-a49f-4ef9-a94d-360636f7465d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 26.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0005', '5901245b-300b-4966-87d4-a5b8a4e1c1e3', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 18.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0006', '5901245b-300b-4966-87d4-a5b8a4e1c1e3', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 18.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0007', 'afdd0905-f967-4da5-b56c-6c1ed47a83f9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 18.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0008', 'afdd0905-f967-4da5-b56c-6c1ed47a83f9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 18.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0009', '7b728eff-a3a3-4421-ba26-510b939bddaf', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 18.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0010', '7b728eff-a3a3-4421-ba26-510b939bddaf', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 18.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0011', '473dfc03-257b-435a-b92b-3b3b93a695e9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 18.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0012', '473dfc03-257b-435a-b92b-3b3b93a695e9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 18.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0013', '7481c451-2f56-4d6c-a52d-413cf9e176fd', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0014', '0b89c0fa-b074-43fa-b7ba-6f689802897a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0015', 'e9311895-7c25-4b7f-b571-49eb2d909b17', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0016', 'c1c94d1a-afea-43c1-bf3c-2d2114209d39', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0017', '01ad7cbc-db22-425c-95a4-09376df6f91e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 9.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0018', 'f60cffa4-d3fb-4605-9fed-14ce4e1d4170', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0019', '96a3e207-d950-4518-8cab-1789d4d6fe18', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0020', 'e554ad64-e373-4916-81f2-66ec70666184', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0021', '02b98ef1-1b58-41ca-beaf-c024c7cd7d4a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0022', '16c49bd2-2329-4732-9ad0-4add34417833', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0023', '933c980b-bfe2-435a-85ee-fffc8145f959', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 8.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0024', '11fd200c-78e4-4fbd-b3bd-6f260d6db54e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0025', 'e554ad64-e373-4916-81f2-66ec70666184', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0026', '03f29c05-17da-4f4f-ba13-1496ce167b7c', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0027', '00f3829d-8a83-4e1c-8b2d-c000e7b90b2e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0028', 'b55c49f7-6a13-4cf3-8556-bc8297eac5a8', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0029', 'b55c49f7-6a13-4cf3-8556-bc8297eac5a8', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0030', 'ad68f0a4-7d36-4790-820d-3871f4ea3374', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0031', '56fb5cc6-14f8-4206-8e1f-28bd7a562a58', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0032', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0033', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0034', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0035', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0036', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0037', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0038', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0039', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0040', '2c7b30e0-fe3d-4ef3-b144-a5a0bb06e627', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0041', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0042', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0043', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0044', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0045', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0046', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0047', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0048', 'a84321f6-89a7-42e5-ba3a-d7eecf4fa34b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0049', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 4.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0050', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 3.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0051', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 36.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0052', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 63.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0053', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 14.0, 'Migración', 'Carga inicial de migracion (Egreso ya registrado en archivo original)', '', '', '', '', 0),
  ('MV-0054', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 22.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0055', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 10.0, 'Migración', 'Carga inicial de migracion (Egreso ya registrado en archivo original)', '', '', '', '', 0),
  ('MV-0056', '80990d9e-8a59-4636-a917-d15447f26865', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 20.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0057', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0058', '648174dc-bd87-4bf5-8c23-d9a73ab6d613', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Carga inicial de migracion (Egreso ya registrado en archivo original)', '', '', '', '', 0),
  ('MV-0059', 'ab3a210d-383a-49bb-89e8-1b3454b5b82d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 30.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0060', '6e0306c8-d73b-41df-9759-d67412b80fdf', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 5.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0061', 'eb0e5efc-34b4-4016-9880-831dacaa9f4f', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0062', 'eb0e5efc-34b4-4016-9880-831dacaa9f4f', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0063', 'b3fb077a-baa4-4da4-be89-80d2507dcb2a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0064', 'b3fb077a-baa4-4da4-be89-80d2507dcb2a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0065', 'c4493361-bae3-46d7-974e-c2255b158276', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0066', 'c4493361-bae3-46d7-974e-c2255b158276', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0067', '084b59be-bc66-40c4-8bfd-f89ab28f0218', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0068', '084b59be-bc66-40c4-8bfd-f89ab28f0218', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0069', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0070', 'ceae5bae-da87-4e6b-a501-6d1374bb25c7', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0071', '2c90bb77-342a-4be6-b500-b8690532f837', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0072', '2c90bb77-342a-4be6-b500-b8690532f837', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0073', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0074', '9ef17fff-6b19-446d-824d-b7e54c64e2f4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0075', 'c1499e22-4266-46a0-b526-e07b82a03a6b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0076', 'bbb83512-654d-4c80-baed-e79431c675ea', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0077', 'e8de4f0f-8fa4-4357-bdd6-8038c3759dc9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0078', 'dacd324f-d784-4538-91e3-bbb0dc8d17ec', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0079', '6ef9acf5-ceab-4282-8a17-c8d29d3dc1cb', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0080', 'c2e8f4bf-9682-435f-965f-59340dda9b28', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0081', '12f6100c-15e6-47f1-9b1c-29aa62762f36', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0082', '0f7c5d92-de48-4d15-a9cd-2e09cc1339ca', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0083', '753124de-8c31-4e41-8888-ae7fa7011a75', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0084', 'd3d6a82c-8691-427c-b6a4-bf00add5a3cb', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0085', 'dfd39fdb-5a2d-4e88-883f-7f7b381b1b08', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0086', 'fe28ee6f-90b4-4a0d-86b8-1534b2656768', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0087', '17e4ba6d-9ec2-4a7f-8e42-e7703adb38a2', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0088', '404de0b2-ac41-4ce6-b51c-36218cd67cfe', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0089', '13bae5d8-9847-490a-b743-fb4b9eb14039', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0090', 'b6800d0d-5295-4297-be6e-49371aa30e50', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0091', '69f6b71d-444a-4f88-b4cf-80aca7f6c99e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0092', '7e43caa4-e8ae-4766-9894-d3da8797252b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0093', '5674c4ac-f1ea-4c2b-9563-8fac36f5000a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0094', '66844b65-e5dc-4586-b79e-73cf34e9f59f', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0095', '66844b65-e5dc-4586-b79e-73cf34e9f59f', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0096', 'ef068ee3-825a-41ae-b65a-a607fee01d2d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0097', 'ef068ee3-825a-41ae-b65a-a607fee01d2d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0098', 'a78e9350-fba3-4f76-b3c9-b684c2d99cc6', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0099', 'a78e9350-fba3-4f76-b3c9-b684c2d99cc6', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0100', '8692960c-57c6-41fc-9cc2-11a75a322653', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0101', '8692960c-57c6-41fc-9cc2-11a75a322653', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0102', '14438ed1-d992-49d1-9e54-e283b662ac3a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0103', 'bea1ce2d-f8cb-4a0b-b8a5-4eb035ab68ca', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0104', '3713d3b3-8a0e-4689-b0d3-2a13af2bf3be', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0105', '3713d3b3-8a0e-4689-b0d3-2a13af2bf3be', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0106', '25f984d3-dba4-426d-b0b3-c633e53c1807', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0107', '25f984d3-dba4-426d-b0b3-c633e53c1807', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Salida', 1.0, 'Migración', 'Egreso total por entrega/instalacion del equipo (item con Estado = Entregado, ya no permanece en custodia de preservacion)', '', '', '', '', 0),
  ('MV-0108', '018e1536-f3ff-44a7-b90c-04722fa5234d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0109', '62a514f5-9b8c-4019-b39a-d9231e3c4bd0', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0110', 'ee2112d5-b01e-40e9-bad8-ed19ca6add4b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0111', '1cac78b0-e420-4338-8d55-af736705d2e4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0112', '9558d128-1ddd-40d4-b427-aeb21a42dfec', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0113', '62f17211-6890-4d76-af4a-7b1bb9f80e19', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0114', '30e5190b-d3d9-4443-9596-8f8f76b51c04', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0115', '6422df35-be9a-401c-95e7-494841c0d8a3', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0116', '36b17d47-b46a-437c-890d-3a25ac953572', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0117', '8c6e5ad2-e873-404a-869b-c5ddd9c172b8', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0118', '8c6e5ad2-e873-404a-869b-c5ddd9c172b8', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0119', 'ef4e495c-5cfe-4929-85d6-2fbb53f9b7e7', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0120', 'bcd39a50-0bd3-4e11-bfc2-3147f2950c27', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0121', '92e9f305-0745-4539-9c40-7be995d9ba5e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0122', '7688af81-f3e5-412d-ab31-2085cae82c73', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0123', 'd30c45b2-6e00-4990-8868-aa491841030f', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0124', '182d76f4-eb43-4a02-92d2-a371f7553af1', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0125', 'aa8830ae-632b-42d1-a027-7c4d3a948c93', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0126', 'ba31f120-4306-4a09-935c-ba6c440ceffa', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0127', '9005be76-0416-4466-aca8-5bd27717ca76', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0128', '76cbfc3c-6098-4a2b-8cf1-25e38f2c79fa', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0129', '84026450-9241-4e43-ada3-eae7a3f433fd', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0130', 'bf3a192f-022c-4fff-8430-04ee42d2d794', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0131', 'a9cf2ddc-0056-437a-a6c8-a65b66c47800', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0132', '9c72ee48-2d47-4c3d-bcef-754cf28de4ff', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0133', '9c72ee48-2d47-4c3d-bcef-754cf28de4ff', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0134', 'e831ef08-139d-40a2-9a1f-12b504e1d81b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0135', '94b2fe89-bada-4f62-924d-03f30e77823c', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0136', '77dd3fb1-8c43-4eba-9489-6e8e7c1a4877', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0137', 'ecd6ef21-ffad-4542-80c0-125174749d07', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0138', '83be2e29-10a8-4deb-9e72-40a50b65f2ef', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0139', '0a94f7ac-029e-44a5-bdd1-ec3788051c26', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0140', '98b4defe-aac9-4b7e-80e3-c3d4bd6f6915', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0141', '7081ee16-65ad-4182-961a-44a295ca8f92', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0142', '75721c34-a69e-45f1-8212-fb37a3d7b049', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0143', 'b5700a54-72e6-4ab0-a166-a8f8ac9ccabe', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0144', 'bf2190cc-11ed-46d2-a9be-9e685de8bb54', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0145', 'dd887624-0923-4f0f-8f9f-d0e7ba865f9e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0146', '87eb97e8-7a26-4616-b09b-025f3ead1dd8', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0147', 'e9cc35e9-85a8-47cf-947d-e3a9aad660da', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0148', '27b030ca-7741-4033-9c64-803523371e61', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0149', 'a8e7b770-dace-40cd-a44b-a26b059c326b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0150', '50d33e8f-6f0b-47da-bc57-276f91ea13fa', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0151', '1cc5e32b-b39b-4bcf-8db2-e632fac4f91e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0152', '1377464b-f46a-4657-ba18-d5f4e371229a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0153', '54cce9eb-b64a-4b81-a002-826401cc7d49', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0154', 'b0b7d55b-a80d-4355-9799-536c3e90c097', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0155', '9d9bf323-abdd-495c-b319-071ffc8e529a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0156', 'ca44054d-86d1-4e1b-ac5a-f80dec1e9783', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0157', '666f86a5-1ee1-4d43-9785-c8aa45b5c799', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0158', '44310262-c60e-4ceb-b0f5-8c2d3011901a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0159', '1c039a87-a0dc-4846-b5b9-1d96c6866e87', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0160', '5d510ee6-632a-45d2-924d-be511ec6ab47', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0161', '5d510ee6-632a-45d2-924d-be511ec6ab47', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0162', '4a48ecb5-c75a-4009-b35e-ecca43fbb1d4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0163', 'e029b01d-81a0-4d8d-a199-afa9b7e5c860', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0164', '85cf1ac1-f007-4d16-8405-cff521897864', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0165', '85cf1ac1-f007-4d16-8405-cff521897864', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0166', '14438ed1-d992-49d1-9e54-e283b662ac3a', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0167', '3857e29a-acf8-4119-bdc7-a6c03433131d', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0168', '4778ae04-637f-4c36-a667-fdb69dbf5306', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0169', '26eed5c5-7787-4397-85f2-7910f5838029', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0170', 'd43384f6-0996-4a23-8df5-daa68a3c89b9', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0171', '4e26b1fa-706e-446b-9418-3fdd88a57fe3', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0172', 'a16c18d6-f013-427b-9477-bbd6eb020418', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0173', '045f6d3d-939d-4d73-9b04-3da1ea5428dd', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0174', 'a10ea314-d123-4f32-845b-1153a193c37c', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0175', 'a8dbcefd-c257-4428-9214-663df8d8ba25', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 2.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0176', 'ed4ede8c-c434-4821-9b96-37aaeca6f2b2', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0177', '5a569695-147a-40ab-bd66-75a544b1c557', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0178', '13187bce-ba84-475c-8c83-5e1bcd12d7dd', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 16.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0179', 'dc72a5cd-673b-44d1-9e0e-aa97d03eee6e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 15.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0180', '33024fa1-28d2-4d80-b76a-e1563af587b5', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 5.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0181', '0ec7dfa4-89a9-41a2-b4bb-90a5120facc4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 2.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0182', '8042a79b-204b-437c-99b5-e560954e72f4', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0183', 'ba9895f1-3098-4437-b3ec-102b60c4ae21', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0184', '169f09b2-31e2-433d-a23c-a5430ba7eca6', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0185', 'b401ad6e-f26c-46a7-8552-3498b5a4747b', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0),
  ('MV-0186', '78632100-24ea-4276-9347-03ef20e1dc2e', '2026-07-11', '00:00:00', '2026-07-11 00:00:00', 'Entrada', 1.0, 'Migración', 'Carga inicial de migracion (Stock Inicial del archivo original)', '', '', '', '', 0)
ON CONFLICT (id) DO NOTHING;

-- fotos: sin filas para migrar.

-- evidencias: sin filas para migrar.

-- validaciones: 5 filas
INSERT INTO public.validaciones (id, nombre, modulo, tipo, valor, activo, descripcion) VALUES
  ('picking_ticket_required', 'Picking Ticket Obligatorio', 'despachos', 'boolean', 'false', 1, 'Exige ingresar el Picking Ticket al despachar'),
  ('fmr_required', 'FMR Obligatorio', 'despachos', 'boolean', 'true', 1, 'Exige ingresar la Ficha de Movimiento de Repuesto (FMR)'),
  ('allow_negative_stock', 'Permitir Stock Negativo', 'despachos', 'boolean', 'false', 1, 'Permite despachar más cantidad de la disponible en stock'),
  ('min_photos_preservacion', 'Evidencias Mínimas Preservación', 'preservacion', 'number', '1', 1, 'Cantidad mínima de fotos requeridas al realizar chequeo'),
  ('stock_minimo_alerta', 'Umbral de Stock Bajo', 'stock', 'number', '5', 1, 'Nivel de stock bajo el cual se activa el estado crítico')
ON CONFLICT (id) DO NOTHING;

-- auditoria: 5 filas
INSERT INTO public.auditoria ("fechaHora", "usuario", "accion", "detalle") VALUES
  ('2026-07-12 09:38:48', 'admin', 'UPDATE_VALIDATION', 'Configuración picking_ticket_required establecida a false (activo: false)'),
  ('2026-07-12 09:38:49', 'admin', 'UPDATE_VALIDATION', 'Configuración picking_ticket_required establecida a false (activo: true)'),
  ('2026-07-12 09:38:51', 'admin', 'UPDATE_VALIDATION', 'Configuración picking_ticket_required establecida a true (activo: true)'),
  ('2026-07-12 09:38:52', 'admin', 'UPDATE_VALIDATION', 'Configuración picking_ticket_required establecida a false (activo: true)'),
  ('2026-07-12 09:39:20', 'admin', 'UPDATE_VALIDATION', 'Configuración fmr_required establecida a true (activo: true)')
ON CONFLICT DO NOTHING;

-- programas_preservacion: sin filas para migrar.

-- preservaciones: sin filas para migrar.

-- evidencias_preservacion: sin filas para migrar.

-- ==========================================================================
-- CHEQUEO OBLIGATORIO: falla la ejecución si items no tiene exactamente 157.
-- ==========================================================================
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM public.items) <> 157 THEN
    RAISE EXCEPTION 'Total incorrecto: se esperaban 157 items y se cargaron %',
      (SELECT COUNT(*) FROM public.items);
  END IF;
END $$;

-- ==========================================================================
-- FILAS EXCLUIDAS (tablas hijas con FK huérfana, no relacionado a los 19 de
-- arriba — esto ya existía en database.db desde antes de esta corrección)
-- ==========================================================================
-- Total: 20
-- programas_preservacion: excluida (item_id='N000002' no existe en items — huérfana ya en el SQLite original) -> fila: {'item_id': 'N000002', 'frecuencia_dias': 0, 'tipo_resguardo': 'CONTROL DE INVENTARIO', 'protocolos': '', 'ultima_fecha': None, 'proxima_fecha': None, 'estado': 'En Plazo', 'activo': 1}
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_0_1783830675718
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_1_1783830675724
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_2_1783830675732
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_3_1783830675739
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_4_1783830675746
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_5_1783830675752
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_6_1783830675760
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_7_1783830675767
-- evidencias: excluida (tipo='movimiento' recordId='MV-0187' no existe en la tabla referenciada) -> id=movimiento_MV-0187_8_1783830675774
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_0_1783830682398
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_1_1783830682405
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_2_1783830682412
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_3_1783830682418
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_4_1783830682425
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_5_1783830682432
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_6_1783830682439
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_7_1783830682454
-- evidencias: excluida (tipo='movimiento' recordId='MV-0188' no existe en la tabla referenciada) -> id=movimiento_MV-0188_8_1783830682463
-- evidencias: excluida (tipo='movimiento' recordId='MV-0189' no existe en la tabla referenciada) -> id=movimiento_MV-0189_0_1783841991206

-- ==========================================================================
-- COMPROBACIONES DE INTEGRIDAD REFERENCIAL (cada una debe devolver 0 filas)
-- ==========================================================================

SELECT pp.* FROM public.programas_preservacion pp LEFT JOIN public.items i ON i.id = pp.item_id WHERE i.id IS NULL;
SELECT m.* FROM public.movimientos m LEFT JOIN public.items i ON i.id = m."itemId" WHERE i.id IS NULL;
SELECT e.* FROM public.ejecuciones e LEFT JOIN public.items i ON i.id = e."itemId" WHERE e."itemId" IS NOT NULL AND i.id IS NULL;
SELECT ev.* FROM public.evidencias ev
LEFT JOIN public.movimientos m ON ev.tipo = 'movimiento' AND m.id = ev."recordId"
LEFT JOIN public.ejecuciones e2 ON ev.tipo = 'ejecucion' AND e2.id = ev."recordId"
LEFT JOIN public.items it2 ON ev.tipo = 'item' AND it2.id::text = ev."recordId"
WHERE COALESCE(m.id, e2.id, it2.id::text) IS NULL;
SELECT pr.* FROM public.preservaciones pr LEFT JOIN public.items i ON i.id = pr.item_id WHERE i.id IS NULL;
SELECT evp.* FROM public.evidencias_preservacion evp LEFT JOIN public.preservaciones pr ON pr.id = evp.preservacion_id WHERE pr.id IS NULL;
-- Informativo (no error): materiales que comparten Item Code — CORRECTO que existan.
SELECT "itemCode", COUNT(*) FROM public.items WHERE "itemCode" IS NOT NULL AND "itemCode" <> '' GROUP BY "itemCode" HAVING COUNT(*) > 1 ORDER BY 2 DESC;
