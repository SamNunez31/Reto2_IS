import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as amqp from 'amqplib';
import { ejecutarConCorrelacion } from '../../common/correlacion/contexto';
import { logJson } from '../../common/logging/log-json';
import {
  CONSUMIDORES,
  ESPERA_REINTENTO_MS,
  EXCHANGE_DLX,
  EXCHANGE_EVENTOS,
  MAX_INTENTOS,
  PREFETCH,
  claveMuerta,
  claveReintento,
  cola,
  colaMuerta,
  colaReintento,
} from './topologia-eventos';

/** Plazo máximo para que el broker confirme una publicación (AMQP_PUBLICACION_TIMEOUT_MS; ausente o inválido = 5000 ms). */
function plazoPublicacionMs(): number {
  const n = Number(process.env.AMQP_PUBLICACION_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 15_000;
}

/** El broker no está disponible o no respondió: no es culpa del evento que se intentaba publicar. */
export class ErrorBrokerNoDisponible extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorBrokerNoDisponible';
  }
}

/**
 * ¿El fallo es del broker o de la conexión (y no del evento)? El outbox no gasta intentos por estos errores:
 * una caída de RabbitMQ no debe mandar eventos sanos a cuarentena.
 */
export function esErrorDeInfraestructura(e: unknown): boolean {
  if (e instanceof ErrorBrokerNoDisponible) return true;
  if (!(e instanceof Error)) return false;
  const codigo = (e as Error & { code?: string }).code ?? '';
  return (
    ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'ENOTFOUND'].includes(codigo) ||
    e.name === 'IllegalOperationError' ||
    /closed|socket|ECONN|EPIPE/i.test(e.message)
  );
}

/**
 * Espera la confirmación del broker con plazo. Si no llega, rechaza y quien publica reintenta (el outbox lo deja pendiente).
 * Un mensaje que llegue tarde puede duplicarse: los consumidores son idempotentes (evento_procesado).
 */
function confirmarConPlazo(publicar: (cb: (err?: unknown) => void) => void): Promise<void> {
  const plazo = plazoPublicacionMs();
  return new Promise<void>((resolver, rechazar) => {
    const temporizador = setTimeout(() => rechazar(new ErrorBrokerNoDisponible(`RabbitMQ no confirmó la publicación en ${plazo} ms`)), plazo);
    publicar((err) => {
      clearTimeout(temporizador);
      if (err) rechazar(err instanceof Error ? err : new Error(String(err)));
      else resolver();
    });
  });
}

/** Evento de negocio tal como sale de evento_outbox. */
export interface EventoNegocio {
  id: number;
  tipo: string;
  agregado: string;
  agregado_id: string;
  correlacion_id: string;
  /** X-Correlation-Id de la petición HTTP que originó el evento (null si lo generó un job). */
  traza_id?: string | null;
  payload: Record<string, unknown>;
  created_at: Date;
}

export type Consumidor = (evento: EventoNegocio) => void | Promise<void>;

/** Solo para pruebas automáticas: el bus entrega en el mismo proceso, sin RabbitMQ. */
export function busEnMemoria(): boolean {
  return (process.env.BUS_MODO ?? '').trim().toLowerCase() === 'memoria';
}

/**
 * ¿Este proceso debe hablar con RabbitMQ? Los jobs (y por tanto la publicación) corren solo en el monolito
 * o en el servicio `integration`; los otros servicios no publican y no necesitan conexión.
 * El worker de eventos fuerza la conexión con BUS_FORZAR_CONEXION=1.
 */
function debeConectar(): boolean {
  if (process.env.BUS_FORZAR_CONEXION === '1') return true;
  const rol = (process.env.SERVICE_ROLE ?? '').trim().toLowerCase();
  return rol === '' || rol === 'all' || rol === 'integration';
}

/**
 * Bus de eventos sobre RabbitMQ (exchange `posada.eventos`, tipo topic). RabbitMQ es OBLIGATORIO:
 * - Sin AMQP_URL (o si el broker no responde al arrancar) el proceso NO arranca. No hay degradación silenciosa.
 * - Publica con confirmación del broker (confirm channel): el evento se da por publicado solo cuando RabbitMQ lo aceptó.
 * - Si la conexión se cae después, amqplib reconecta solo y se vuelve a declarar la topología y los consumidores.
 * - Cada consumidor lee de su propia cola durable con ack manual, hasta MAX_INTENTOS reintentos con espera
 *   (cola .retry con TTL) y, si sigue fallando, el mensaje va a su DLQ (cola .dlq) para revisarlo.
 * La excepción es BUS_MODO=memoria, pensada solo para pruebas automáticas.
 */
@Injectable()
export class BusEventos implements OnModuleInit, OnModuleDestroy {
  private readonly consumidores = new Map<string, Consumidor>();
  private conexion?: amqp.RecoveringChannelModel;
  private pub?: amqp.ConfirmChannel;
  private con?: amqp.Channel;

  async onModuleInit(): Promise<void> {
    if (busEnMemoria()) {
      logJson('warn', 'bus_eventos_memoria', { motivo: 'BUS_MODO=memoria (solo pruebas automáticas)' });
      return;
    }
    if (!debeConectar()) {
      logJson('info', 'bus_eventos_sin_conexion', { motivo: 'este servicio no publica ni consume eventos' });
      return;
    }
    const url = (process.env.AMQP_URL ?? '').trim();
    if (!url) {
      throw new Error(
        'AMQP_URL es obligatoria: el bus de eventos usa RabbitMQ. Defínela en .env (local: amqp://guest:guest@localhost:5672). ' +
          'Solo las pruebas automáticas pueden usar BUS_MODO=memoria.',
      );
    }
    const conexion = await amqp.connect(url, {
      recovery: {
        initialMaxRetries: 3, // al arrancar, falla rápido si el broker no responde
        setup: (modelo: amqp.ChannelModel) => this.armar(modelo), // tras cada (re)conexión
      },
    });
    conexion.on('disconnect', (err) => logJson('warn', 'bus_desconectado', { error: err?.message }));
    conexion.on('reconnect-scheduled', (i) => logJson('warn', 'bus_reconectando', { intento: i.attempt, espera_ms: i.delay }));
    conexion.on('error', (err) => logJson('error', 'bus_error', { error: err?.message }));
    this.conexion = conexion;
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.conexion?.close();
    } catch {
      /* ya cerrada */
    }
  }

  /** Registra un consumidor. `nombre` debe existir en CONSUMIDORES: define su cola y sus claves de enrutamiento. */
  suscribir(c: Consumidor, nombre: string): void {
    if (!CONSUMIDORES.some((d) => d.nombre === nombre)) {
      throw new Error(`Consumidor "${nombre}" no definido en topologia-eventos.ts`);
    }
    this.consumidores.set(nombre, c);
    if (this.con) void this.enlazar(nombre, c, this.con); // ya conectado: se engancha de inmediato
  }

  /**
   * Publica un evento y espera la confirmación del broker. Si RabbitMQ no confirma, lanza el error:
   * el job de outbox no marca el evento como publicado y lo reintenta en la siguiente corrida.
   */
  async publicar(evento: EventoNegocio): Promise<void> {
    if (busEnMemoria()) {
      for (const fn of this.consumidores.values()) await fn(evento);
      return;
    }
    const canal = this.pub;
    if (!canal) throw new ErrorBrokerNoDisponible('RabbitMQ no disponible: el evento sigue pendiente en el outbox');
    await confirmarConPlazo((cb) => {
      canal.publish(
        EXCHANGE_EVENTOS,
        evento.tipo,
        Buffer.from(JSON.stringify(evento)),
        {
          persistent: true,
          messageId: String(evento.id),
          correlationId: evento.correlacion_id,
          type: evento.tipo,
          contentType: 'application/json',
          timestamp: Date.now(),
          ...(evento.traza_id ? { headers: { 'x-traza-id': evento.traza_id } } : {}),
        },
        cb,
      );
    });
  }

  /** Mensajes que hay en la DLQ de cada consumidor (consulta pasiva; usa un canal propio para no afectar al consumo). */
  async mensajesEnDlq(): Promise<Record<string, number>> {
    if (busEnMemoria()) return Object.fromEntries(CONSUMIDORES.map((c) => [c.nombre, 0]));
    return this.conCanal(async (canal) => {
      const r: Record<string, number> = {};
      for (const c of CONSUMIDORES) r[c.nombre] = (await canal.checkQueue(colaMuerta(c.nombre))).messageCount;
      return r;
    });
  }

  /**
   * Devuelve hasta `limite` mensajes de la DLQ de un consumidor a su cola principal (con los intentos en 0).
   * Cada mensaje se confirma (ack) solo cuando el broker confirmó el reenvío; si falla, vuelve a la DLQ y se lanza el error.
   */
  async reprocesarDlq(consumidor: string, limite: number): Promise<{ reprocesados: number; restantes: number }> {
    if (!CONSUMIDORES.some((c) => c.nombre === consumidor)) throw new Error(`Consumidor "${consumidor}" no definido en topologia-eventos.ts`);
    if (busEnMemoria()) return { reprocesados: 0, restantes: 0 };
    return this.conCanal(async (canal) => {
      const { messageCount } = await canal.checkQueue(colaMuerta(consumidor));
      const total = Math.min(messageCount, limite);
      let n = 0;
      for (; n < total; n++) {
        const m = await canal.get(colaMuerta(consumidor), { noAck: false });
        if (!m) break;
        try {
          // Exchange por defecto: va solo a la cola de ese consumidor (no se duplica en los demás)
          await this.publicarConConfirmacion('', cola(consumidor), m.content, {
            persistent: true,
            messageId: m.properties.messageId,
            correlationId: m.properties.correlationId,
            type: m.properties.type,
            contentType: m.properties.contentType,
            headers: { 'x-intentos': 0, 'x-reprocesado': true },
          });
        } catch (e) {
          this.seguro(() => canal.nack(m, false, true)); // vuelve a la DLQ: no se pierde
          throw e;
        }
        this.seguro(() => canal.ack(m));
      }
      return { reprocesados: n, restantes: messageCount - n };
    });
  }

  /** Canal de vida corta para operar colas sin tocar el canal de consumo (un error de cola cierra el canal). */
  private async conCanal<T>(fn: (canal: amqp.Channel) => Promise<T>): Promise<T> {
    if (!this.conexion) throw new ErrorBrokerNoDisponible('RabbitMQ no disponible');
    const canal = await this.conexion.createChannel();
    try {
      return await fn(canal);
    } finally {
      try {
        await canal.close();
      } catch {
        /* ya cerrado */
      }
    }
  }

  /** Se ejecuta tras cada conexión: crea los canales, declara la topología y engancha los consumidores. */
  private async armar(modelo: amqp.ChannelModel): Promise<void> {
    const pub = await modelo.createConfirmChannel();
    const con = await modelo.createChannel();
    await con.prefetch(PREFETCH);
    await this.declararTopologia(pub);
    this.pub = pub;
    this.con = con;
    for (const [nombre, fn] of this.consumidores) await this.enlazar(nombre, fn, con);
    logJson('info', 'bus_eventos_rabbitmq', {
      exchange: EXCHANGE_EVENTOS,
      colas: CONSUMIDORES.map((c) => cola(c.nombre)),
      consumiendo: [...this.consumidores.keys()],
    });
  }

  /** Ambos lados declaran lo mismo (idempotente): un evento nunca se pierde por una cola no declarada. */
  private async declararTopologia(canal: amqp.Channel): Promise<void> {
    await canal.assertExchange(EXCHANGE_EVENTOS, 'topic', { durable: true });
    await canal.assertExchange(EXCHANGE_DLX, 'direct', { durable: true });
    for (const c of CONSUMIDORES) {
      // Cola principal: lo que se rechaza sin reencolar (mensaje ilegible o intentos agotados) va a la DLQ
      await canal.assertQueue(cola(c.nombre), {
        durable: true,
        arguments: { 'x-dead-letter-exchange': EXCHANGE_DLX, 'x-dead-letter-routing-key': claveMuerta(c.nombre) },
      });
      // Cola de reintento: el mensaje espera aquí y al vencer el TTL vuelve a la cola principal
      await canal.assertQueue(colaReintento(c.nombre), {
        durable: true,
        arguments: {
          'x-message-ttl': ESPERA_REINTENTO_MS,
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': cola(c.nombre),
        },
      });
      await canal.assertQueue(colaMuerta(c.nombre), { durable: true });
      await canal.bindQueue(colaReintento(c.nombre), EXCHANGE_DLX, claveReintento(c.nombre));
      await canal.bindQueue(colaMuerta(c.nombre), EXCHANGE_DLX, claveMuerta(c.nombre));
      for (const clave of c.claves) await canal.bindQueue(cola(c.nombre), EXCHANGE_EVENTOS, clave);
    }
  }

  private async enlazar(nombre: string, fn: Consumidor, canal: amqp.Channel): Promise<void> {
    await canal.consume(
      cola(nombre),
      (m) => {
        if (m) void this.procesar(nombre, fn, m, canal);
      },
      { noAck: false },
    );
  }

  private async procesar(nombre: string, fn: Consumidor, m: amqp.ConsumeMessage, canal: amqp.Channel): Promise<void> {
    let evento: EventoNegocio;
    try {
      evento = JSON.parse(m.content.toString()) as EventoNegocio;
    } catch (err) {
      // Mensaje ilegible: reintentar no lo arregla, va directo a la DLQ
      logJson('error', 'bus_mensaje_ilegible', { cola: cola(nombre), error: (err as Error).message });
      this.seguro(() => canal.nack(m, false, false));
      return;
    }
    // Todo lo que haga el consumidor (logs, llamadas a Booking) hereda la correlación de la petición que originó el evento
    await ejecutarConCorrelacion(evento.traza_id ?? evento.correlacion_id, async () => {
      try {
        await fn(evento);
        this.seguro(() => canal.ack(m));
      } catch (err) {
        await this.fallo(nombre, m, canal, err as Error);
      }
    });
  }

  /** Reintenta con espera (cola .retry) hasta MAX_INTENTOS; después el mensaje va a la DLQ. */
  private async fallo(nombre: string, m: amqp.ConsumeMessage, canal: amqp.Channel, err: Error): Promise<void> {
    const intentos = Number(m.properties.headers?.['x-intentos'] ?? 0) + 1;
    const base = { cola: cola(nombre), intento: intentos, de: MAX_INTENTOS, mensaje_id: m.properties.messageId, error: err.message };
    if (intentos >= MAX_INTENTOS) {
      logJson('error', 'bus_mensaje_a_dlq', { ...base, dlq: colaMuerta(nombre) });
      this.seguro(() => canal.nack(m, false, false)); // dead-letter → q.posada.<c>.dlq
      return;
    }
    try {
      await this.publicarConConfirmacion(EXCHANGE_DLX, claveReintento(nombre), m.content, {
        persistent: true,
        messageId: m.properties.messageId,
        correlationId: m.properties.correlationId,
        type: m.properties.type,
        contentType: m.properties.contentType,
        headers: { 'x-intentos': intentos },
      });
      logJson('warn', 'bus_reintento_programado', { ...base, espera_ms: ESPERA_REINTENTO_MS });
      this.seguro(() => canal.ack(m)); // la copia ya está en la cola de reintento
    } catch (e) {
      // No se pudo programar el reintento: se devuelve a la cola para no perder el mensaje
      logJson('error', 'bus_reintento_fallido', { ...base, error: (e as Error).message });
      this.seguro(() => canal.nack(m, false, true));
    }
  }

  private publicarConConfirmacion(exchange: string, clave: string, contenido: Buffer, opciones: amqp.Options.Publish): Promise<void> {
    const canal = this.pub;
    if (!canal) return Promise.reject(new ErrorBrokerNoDisponible('canal de publicación no disponible'));
    return confirmarConPlazo((cb) => {
      canal.publish(exchange, clave, contenido, opciones, cb);
    });
  }

  /** Si el canal ya se cerró (reconexión), RabbitMQ reentrega el mensaje: no hay nada más que hacer. */
  private seguro(accion: () => void): void {
    try {
      accion();
    } catch (err) {
      logJson('warn', 'bus_canal_cerrado', { error: (err as Error).message });
    }
  }
}
