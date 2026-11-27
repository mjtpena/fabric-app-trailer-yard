import { AppMarker } from './AppMarker.js';
import { Person } from './Person.js';
import { Spot } from './Spot.js';
import { Trailer } from './Trailer.js';
import { YardMove } from './YardMove.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  Spot: Spot;
  Trailer: Trailer;
  YardMove: YardMove;
};

export const schema = [Person, AppMarker, Spot, Trailer, YardMove];
