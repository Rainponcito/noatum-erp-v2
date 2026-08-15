import dynamic from 'next/dynamic';

// Punto único de import dinámico de glide-data-grid — ItemsGrid.jsx y
// MovimientosGrid.jsx usan el mismo DataEditor (el editor toca `window`
// apenas se importa, así que necesita ssr:false, ver comentario donde se
// usaba antes). Cuando cada archivo tenía su propio dynamic(() =>
// import('@glideapps/glide-data-grid')...), Next.js armaba DOS chunks
// separados con la librería entera duplicada (~560KB cada uno): entrar a
// Materiales Y a Despachos/Recepciones en la misma sesión descargaba la
// misma librería dos veces. Con un solo punto de import, Next arma un
// único chunk compartido — se descarga una vez y sirve para ambas
// grillas.
const DataEditor = dynamic(() => import('@glideapps/glide-data-grid').then((m) => m.DataEditor), { ssr: false });

export default DataEditor;
