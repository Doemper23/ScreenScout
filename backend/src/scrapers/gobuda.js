import { scrapeSite } from './pannonia.js';
export const CINEMA_ID = 'gobuda';
export const scrape = (ctx) => scrapeSite({ cinemaId: CINEMA_ID, base: 'https://gobudamozi.hu' }, ctx);
