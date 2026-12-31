import { medianaDePinterest } from './fotosDePinterest';

describe('medianaDePinterest', () => {
  it('cambia solo el tamaño', () => {
    expect(medianaDePinterest('https://i.pinimg.com/236x/ab/cd/ef/1.jpg')).toBe('https://i.pinimg.com/736x/ab/cd/ef/1.jpg');
  });

  it.each([
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:1',
    'https://i.pinimg.com/736x/ab/cd/ef/1.jpg',
    'http://i.pinimg.com/236x/ab/cd/ef/1.jpg',
    'https://i.pinimg.com.otro.com/236x/ab/cd/ef/1.jpg',
    'https://otro.com/i.pinimg.com/236x/1.jpg',
  ])('%s no tiene', (miniatura) => {
    expect(medianaDePinterest(miniatura)).toBeNull();
  });
});
