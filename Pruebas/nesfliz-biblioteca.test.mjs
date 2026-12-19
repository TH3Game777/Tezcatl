// Pruebas de «Continuar viendo» por categoría (12-12-2026): la fila de cada pestaña solo
// muestra los títulos que están dentro de esa biblioteca, comparando rutas de archivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bibliotecaDeRuta } from '../App/nesfliz.mjs';

const BIBLIOTECAS = [
  { ItemId: 'humor', Name: 'Humor', Locations: ['X:\\Ejemplo\\Archivo\\Humor'] },
  { ItemId: 'series', Name: 'Series', Locations: ['X:\\Ejemplo\\Archivo\\Series'] },
  { ItemId: 'otros', Name: 'Otros', Locations: ['X:\\Ejemplo\\Archivo\\Cortos', 'X:\\Ejemplo\\Archivo\\Nueva carpeta'] },
  { ItemId: 'musica', Name: 'Música', Locations: ['X:\\Ejemplo\\Musica'] }
];

test('asigna el título a su biblioteca por la ruta', () => {
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Humor\\Artista\\Obra.mp4', BIBLIOTECAS), 'humor');
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Series\\Ficcion\\cap 1.mp4', BIBLIOTECAS), 'series');
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Musica\\Grupo\\pista.mp4', BIBLIOTECAS), 'musica');
});

test('no confunde una biblioteca con una carpeta hermana de nombre parecido', () => {
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Humor viejo\\x.mp4', BIBLIOTECAS), '');
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Serie\\x.mp4', BIBLIOTECAS), '');
});

test('tolera barras invertidas o normales, mayúsculas y ruta vacía', () => {
  assert.equal(bibliotecaDeRuta('x:/ejemplo/archivo/humor/a.mp4', BIBLIOTECAS), 'humor');
  assert.equal(bibliotecaDeRuta('', BIBLIOTECAS), '');
  assert.equal(bibliotecaDeRuta('X:\\Otra\\cosa.mp4', BIBLIOTECAS), '');
});

test('elige la carpeta más específica cuando dos bibliotecas se solapan', () => {
  const solapadas = [
    { ItemId: 'grande', Locations: ['X:\\Ejemplo\\Archivo'] },
    { ItemId: 'humor', Locations: ['X:\\Ejemplo\\Archivo\\Humor'] }
  ];
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Humor\\a.mp4', solapadas), 'humor');
  assert.equal(bibliotecaDeRuta('X:\\Ejemplo\\Archivo\\Peliculas\\a.mp4', solapadas), 'grande');
});
