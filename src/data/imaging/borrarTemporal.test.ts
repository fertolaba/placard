import { borrarTemporal } from './borrarTemporal';

const mockArchivos = new Set<string>();
jest.mock('expo-file-system', () => ({
  File: class {
    readonly uri: string;
    constructor(uri: string) {
      this.uri = uri;
      if (!uri.startsWith('file:')) throw new Error('no es un archivo');
    }
    get exists() {
      return mockArchivos.has(this.uri);
    }
    delete() {
      mockArchivos.delete(this.uri);
    }
  },
}));

it('borra solo ese archivo, y nunca lanza un error', () => {
  mockArchivos.add('file:///cache/a.jpg').add('file:///cache/b.jpg');
  borrarTemporal('file:///cache/a.jpg');
  borrarTemporal('file:///cache/a.jpg'); // ya no está
  borrarTemporal('blob:algo');
  expect([...mockArchivos]).toEqual(['file:///cache/b.jpg']);
});
