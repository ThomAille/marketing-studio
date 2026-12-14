// Les briques de l'app pour les montages propres à un projet (config/games/<projet>/montages/<nom>.tsx),
// qu'ils importent depuis '@studio/video'. Un montage reçoit les props de la vidéo (VideoProps) et
// peut reprendre tout ou partie de celui de l'app : ShortVideo entier, ou ses morceaux.
export * from './types';
export * from './shared';
export * from './parts';
export * from './Shot';
export * from './templates';
export * from './free';
export { CoverStill, ShortVideo } from './ShortVideo';
