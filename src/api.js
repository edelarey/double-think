import axios from 'axios';

/**
 * Use same-origin relative URLs so Vite's proxy works in dev and Express
 * serves /api and /outputs from the built app in production.
 */
export const API_BASE = '';

export const api = axios.create({
  baseURL: API_BASE,
});
