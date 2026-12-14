// Le montage d'un projet, donné au rendu par scripts/render-video.mjs (alias webpack) : un composant
// qui reçoit les props de la vidéo (VideoProps).
declare module '@studio/montage' {
  import type React from 'react';
  const Montage: React.FC<any>;
  export default Montage;
}
