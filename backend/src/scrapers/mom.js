// Cinema MOM (MOM Park). Not part of Cinema City any more; own site cinemamom.hu.
import { scrapeSite } from './pannonia.js';
export const CINEMA_ID = 'mom';
export const scrape = (ctx) => scrapeSite({ cinemaId: CINEMA_ID, base: 'https://cinemamom.hu' }, ctx);
