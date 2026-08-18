// Integrantes de cada cuadrilla, copiados tal cual de la hoja "Mapa
// Personas" del Excel de seguimiento (Bodega_HR_KPI_Turnos.xlsm). Lista
// fija de referencia — si alguien cambia de turno hay que actualizarla
// acá. Módulo compartido entre components/business/RankingView.jsx (la
// muestra en pantalla) y app/api/actividad/ranking/export/route.js (la
// imprime en el Excel exportado), para que ambos digan exactamente lo
// mismo sin mantener la lista dos veces.
export const TURNO_INTEGRANTES = {
  A: ['G. Laferte', 'Aldo Zelaya', 'C. Miqueles', 'A. Olivares', 'C. Caucota', 'M. Zelaya', 'C. Ramirez', 'F. Vasquez', 'C. Arias', 'V. Pantoja', 'H. Lutz', 'F. Gonzalez', 'E. Robles'],
  B: ['R. Bustamante', 'C. Riquelme', 'Jessica Lopez', 'Jose Vasquez', 'S. Veloso', 'Paul Harris', 'C. Muñoz', 'N. Gonzalez', 'A. Arriagada', 'M. Alvarez', 'S. Fredes', 'L. Salinas', 'L. Acevedo', 'M. Nuñes', 'G. Arriagada', 'R. Cruz', 'C. Lavin'],
};
