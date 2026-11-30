import 'reflect-metadata';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { NegociacionInterceptor, Representacion } from './negociacion.interceptor';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const express = require('express');

class Ctrl {
  @Representacion('orden') orden() { return undefined; }
  @Representacion('alojamiento') aloj() { return undefined; }
  @Representacion('habitaciones') hab() { return undefined; }
  sinMarca() { return undefined; }
}

const ORDEN = {
  order_id: 'o1', locator: 'BK-1', status: 'CONFIRMED', total_price: 10, currency: 'USD', creation_date: '2026-11-01T00:00:00.000Z',
  accommodation_details: { id: 1, name: 'H', checkin: '2027-01-10', checkout: '2027-01-11', guests: 1, units: [], url: 'u' },
  _links: { self: 'https://x/o1', cancel: 'https://x/o1/cancel' },
};
const ALOJ = { id: 'HTL-1', nombre: 'H', descripcion: 'd', destino: 'Q', direccion: 'd', coordenadasGps: { latitud: 1, longitud: 2 }, estrellas: 3, amenidades: [], galeriaFotos: [], _links: { self: { href: 'https://x/HTL-1' } } };

async function pedir(metodo: keyof Ctrl, accept: string | undefined, cuerpo: unknown) {
  const req = Object.create(express.request);
  req.headers = accept === undefined ? {} : { accept };
  const cab: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => { cab[k.toLowerCase()] = v; }, getHeader: (k: string) => cab[k.toLowerCase()], type: (t: string) => { cab['content-type'] = t; } };
  const ctx = { getHandler: () => Ctrl.prototype[metodo], switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ExecutionContext;
  const next: CallHandler = { handle: () => of(cuerpo) };
  const interceptor = new NegociacionInterceptor(new Reflector());
  const out = await lastValueFrom(interceptor.intercept(ctx, next));
  return { out, cab };
}

describe('NegociacionInterceptor', () => {
  it.each([undefined, '*/*', 'application/json', 'text/html,application/xhtml+xml,*/*;q=0.8', 'application/json, text/plain, */*'])(
    'Accept %p: devuelve el JSON de siempre, sin tocarlo, y avisa Vary: Accept', async (accept) => {
      const { out, cab } = await pedir('orden', accept, ORDEN);
      expect(out).toBe(ORDEN);
      expect(cab.vary).toBe('Accept');
      expect(cab['content-type']).toBeUndefined();
    });

  it('application/hal+json: enlaces HAL y Content-Type hal+json', async () => {
    const { out, cab } = await pedir('orden', 'application/hal+json', ORDEN);
    expect((out as { _links: unknown })._links).toEqual({ self: { href: 'https://x/o1' }, cancel: { href: 'https://x/o1/cancel' } });
    expect(cab['content-type']).toMatch(/^application\/hal\+json/);
  });

  it('application/ld+json en una orden: LodgingReservation', async () => {
    const { out, cab } = await pedir('orden', 'application/ld+json', ORDEN);
    expect(out).toMatchObject({ '@type': 'LodgingReservation', reservationId: 'BK-1', identifier: 'o1' });
    expect(cab['content-type']).toMatch(/^application\/ld\+json/);
  });

  it('application/ld+json en un alojamiento: LodgingBusiness', async () => {
    const { out } = await pedir('aloj', 'application/ld+json', ALOJ);
    expect(out).toMatchObject({ '@type': 'LodgingBusiness', name: 'H' });
  });

  it('habitaciones en JSON-LD: Offers con priceCurrency; en HAL: _embedded', async () => {
    const HAB = { alojamientoId: 'HTL-1', alojamientoNombre: 'H', currency: 'USD', habitaciones: [{ codigo: 'D', nombre: 'Doble', precioBaseNoche: '80.00', habitacionesDisponibles: 1 }], _links: { self: { href: 'https://x/hab' } } };
    const ld = (await pedir('hab', 'application/ld+json', HAB)).out as { makesOffer: Array<{ priceCurrency: string }> };
    expect(ld.makesOffer[0].priceCurrency).toBe('USD');
    const hal = (await pedir('hab', 'application/hal+json', HAB)).out as { _embedded: { habitaciones: unknown[] } };
    expect(hal._embedded.habitaciones).toHaveLength(1);
  });

  it('respeta el orden de preferencia (q) del cliente', async () => {
    const { out } = await pedir('orden', 'application/json;q=0.5, application/ld+json;q=0.9', ORDEN);
    expect(out).toMatchObject({ '@type': 'LodgingReservation' });
  });

  it('un Accept que solo pide un formato que no ofrecemos responde 406 (problem+json)', async () => {
    await expect(pedir('orden', 'application/xml', ORDEN)).rejects.toMatchObject({ status: 406 });
  });

  it('una respuesta vacía (304 de ETag) pasa sin transformar', async () => {
    const { out } = await pedir('aloj', 'application/ld+json', undefined);
    expect(out).toBeUndefined();
  });

  it('una ruta sin @Representacion no se toca (ni Vary)', async () => {
    const { out, cab } = await pedir('sinMarca', 'application/xml', ORDEN);
    expect(out).toBe(ORDEN);
    expect(cab.vary).toBeUndefined();
  });
});
