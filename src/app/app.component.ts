import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService, Barbero, Turno } from './services/api.service';

export type EstadoTurno = 'Confirmado' | 'En silla' | 'Pendiente' | 'Completado';

export interface TurnoDia {
  id: string;
  hora: string;
  cliente: string;
  servicio: string;
  barbero: string;
  silla: string;
  duracionMin: number;
  precio?: number;
  estado: EstadoTurno;
}

export interface UsuarioSesion {
  nombre: string;
  handle: string;
  email: string;
  rol: string;
}

interface EstadoPersistidoCuenta {
  email: string;
  password: string;
  sesionActiva: boolean;
}

const STORAGE_KEY_CUENTA = 'barbershop_studio_cuenta_v1';
const STORAGE_KEY_ESTADOS = 'barbershop_studio_estados_turnos_v1';

const PERFIL_REAL: Readonly<{ nombre: string; handle: string; rol: string }> = {
  nombre: 'Alan Rodrigo Abalos',
  handle: '@alanabalos',
  rol: 'Administrador de Barbería'
};

const PASSWORD_INICIAL = 'Admin1234';
const EMAIL_INICIAL = 'alan@barbershop.studio';

const PRECIOS_SERVICIO: Record<string, number> = {
  'corte clásico': 11500,
  'corte clasico': 11500,
  'corte + barba': 15500,
  'corte pelo + barba': 15500,
  'barba': 10000,
  'diseño / fade': 13500,
  'corte niño': 10500
};

const TURNOS_HOY: TurnoDia[] = [
  {
    id: '1',
    hora: '09:30',
    cliente: 'Martín Gómez',
    servicio: 'Corte Fade + Perfilado de Barba',
    barbero: 'Lucas Ferreira',
    silla: 'Silla 01',
    duracionMin: 45,
    precio: 14500,
    estado: 'Completado'
  },
  {
    id: '2',
    hora: '10:30',
    cliente: 'Nicolás Pereyra',
    servicio: 'Corte Clásico a Tijera',
    barbero: 'Mateo Rojas',
    silla: 'Silla 02',
    duracionMin: 35,
    precio: 11500,
    estado: 'En silla'
  },
  {
    id: '3',
    hora: '11:30',
    cliente: 'Federico Sosa',
    servicio: 'Ritual de Barba + Toalla Caliente',
    barbero: 'Lucas Ferreira',
    silla: 'Silla 01',
    duracionMin: 30,
    precio: 10000,
    estado: 'Confirmado'
  },
  {
    id: '4',
    hora: '13:00',
    cliente: 'Tomás Benítez',
    servicio: 'Combo Corte + Barba Premium',
    barbero: 'Damián Vera',
    silla: 'Silla 03',
    duracionMin: 60,
    precio: 18000,
    estado: 'Confirmado'
  },
  {
    id: '5',
    hora: '15:00',
    cliente: 'Julián Castro',
    servicio: 'Skin Fade + Styling',
    barbero: 'Mateo Rojas',
    silla: 'Silla 02',
    duracionMin: 40,
    precio: 12500,
    estado: 'Pendiente'
  }
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly apiService = inject(ApiService);
  private readonly turnos = signal<TurnoDia[]>([]);
  private barberosMap: Record<string, string> = {};
  private estadosGuardados: Record<string, EstadoTurno> = {};
  private readonly ultimaAccionPorTurno = new Map<string, number>();
  private inicializado = false;

  readonly urlActual = signal<string>('/');
  readonly filtroEstado = signal<'Todos' | EstadoTurno>('Todos');
  readonly filtroBarbero = signal<string>('Todos');
  readonly busqueda = signal<string>('');
  readonly turnoBloqueadoId = signal<string | null>(null);

  // Estado persistente de correo y contraseña
  private correoGuardado = EMAIL_INICIAL;
  private passwordGuardada = PASSWORD_INICIAL;

  // Sesión de usuario
  readonly usuarioActual = signal<UsuarioSesion | null>(null);
  readonly estaLogueado = computed(() => this.usuarioActual() !== null);

  // Modal de inicio de sesión
  readonly modalLoginAbierto = signal<boolean>(false);
  readonly errorLogin = signal<string | null>(null);
  readonly mostrarPasswordLogin = signal<boolean>(false);
  loginIdentificador = '';
  loginPassword = '';

  // Modal / panel de edición de usuario y contraseña
  readonly modalCuentaAbierto = signal<boolean>(false);
  readonly tabCuenta = signal<'usuario' | 'password'>('usuario');
  readonly mensajeGuardado = signal<string | null>(null);
  readonly errorCuenta = signal<string | null>(null);

  // Visibilidad de contraseñas en el modal de cuenta
  readonly mostrarPasswordActual = signal<boolean>(false);
  readonly mostrarPasswordNueva = signal<boolean>(false);
  readonly mostrarPasswordConfirmar = signal<boolean>(false);

  // Campos del formulario de edición (nombre y handle son fijos; solo correo editable)
  editNombre = PERFIL_REAL.nombre;
  editHandle = PERFIL_REAL.handle;
  editEmail = EMAIL_INICIAL;

  // Campos de cambio de contraseña (passwordNueva como signal para reactividad en computed)
  passwordActual = '';
  readonly passwordNueva = signal<string>('');
  passwordConfirmar = '';

  readonly esInicio = computed(() => {
    const ruta = this.urlActual().split('?')[0];
    return ruta === '' || ruta === '/';
  });

  readonly fechaHoy = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date());

  readonly barberosDisponibles = computed(() => {
    const nombres = new Set(this.turnos().map(t => t.barbero));
    return ['Todos', ...Array.from(nombres)];
  });

  readonly totalHoy = computed(() => this.turnos().length);
  readonly activosHoy = computed(
    () => this.turnos().filter(t => t.estado === 'En silla' || t.estado === 'Confirmado').length
  );
  readonly pendientesHoy = computed(
    () => this.turnos().filter(t => t.estado === 'Pendiente').length
  );
  readonly completadosHoy = computed(
    () => this.turnos().filter(t => t.estado === 'Completado').length
  );

  // Evaluación en tiempo real de requisitos obligatorios de contraseña
  readonly requisitosPassword = computed(() => {
    const p = this.passwordNueva();
    const longitudOk = p.length >= 8;
    const mayusculaOk = /[A-Z]/.test(p);
    const minusculaOk = /[a-z]/.test(p);
    const numeroOk = /[0-9]/.test(p);
    const especialOk = /[^A-Za-z0-9]/.test(p);

    const obligatoriosCumplidos =
      Number(longitudOk) +
      Number(mayusculaOk) +
      Number(minusculaOk) +
      Number(numeroOk);

    return {
      longitudOk,
      mayusculaOk,
      minusculaOk,
      numeroOk,
      especialOk,
      obligatoriosCumplidos,
      valida: obligatoriosCumplidos === 4
    };
  });

  readonly fuerzaPassword = computed(() => {
    const p = this.passwordNueva();
    if (!p) {
      return { nivel: 0, texto: 'Sin ingresar', clase: '' };
    }

    const req = this.requisitosPassword();
    if (!req.valida) {
      if (req.obligatoriosCumplidos <= 1) {
        return { nivel: 1, texto: 'Débil (faltan requisitos)', clase: 'weak' };
      }
      return { nivel: 2, texto: 'Incompleta (falta mayúscula, minúscula o número)', clase: 'medium' };
    }

    if (req.especialOk && p.length >= 10) {
      return { nivel: 4, texto: 'Muy segura', clase: 'very-strong' };
    }

    return { nivel: 3, texto: 'Fuerte (cumple todo)', clase: 'strong' };
  });

  readonly turnosFiltrados = computed(() => {
    const estado = this.filtroEstado();
    const barbero = this.filtroBarbero();
    const q = this.busqueda().trim().toLowerCase();

    return this.turnos().filter(turno => {
      const okEstado = estado === 'Todos' || turno.estado === estado;
      const okBarbero = barbero === 'Todos' || turno.barbero === barbero;
      const okTexto =
        !q ||
        turno.cliente.toLowerCase().includes(q) ||
        turno.servicio.toLowerCase().includes(q) ||
        turno.barbero.toLowerCase().includes(q) ||
        turno.silla.toLowerCase().includes(q) ||
        turno.hora.includes(q);
      return okEstado && okBarbero && okTexto;
    });
  });

  constructor() {
    this.cargarEstadoPersistido();
    this.cargarEstadosTurnosPersistidos();
    this.urlActual.set(this.router.url || '/');
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => {
        this.urlActual.set(e.urlAfterRedirects);
        const ruta = e.urlAfterRedirects.split('?')[0];
        if (this.inicializado && (ruta === '' || ruta === '/')) {
          this.sincronizarTurnosDesdeApi();
        }
      });
  }

  ngOnInit(): void {
    const listaBase = TURNOS_HOY.map(t => ({
      ...t,
      estado: this.estadosGuardados[t.id] ?? t.estado
    }));
    const ordenados = listaBase.sort((a, b) => a.hora.localeCompare(b.hora));
    this.turnos.set(ordenados);
    this.inicializado = true;
    this.sincronizarTurnosDesdeApi();
  }

  private puedeProcesarAccionTurno(id: string): boolean {
    if (this.turnoBloqueadoId() === id) {
      return false;
    }
    const ahora = Date.now();
    const anterior = this.ultimaAccionPorTurno.get(id) ?? 0;
    if (ahora - anterior < 400) {
      return false;
    }
    this.ultimaAccionPorTurno.set(id, ahora);
    this.turnoBloqueadoId.set(id);
    setTimeout(() => {
      if (this.turnoBloqueadoId() === id) {
        this.turnoBloqueadoId.set(null);
      }
    }, 350);
    return true;
  }

  private cargarEstadosTurnosPersistidos(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_ESTADOS);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, EstadoTurno>;
      if (parsed && typeof parsed === 'object') {
        this.estadosGuardados = parsed;
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }

  private guardarEstadosTurnosPersistidos(lista: TurnoDia[]): void {
    try {
      const mapa: Record<string, EstadoTurno> = {};
      lista.forEach(t => {
        mapa[t.id] = t.estado;
      });
      this.estadosGuardados = mapa;
      localStorage.setItem(STORAGE_KEY_ESTADOS, JSON.stringify(mapa));
    } catch {
      // Ignorar errores de cuota o modo privado
    }
  }

  private cargarEstadoPersistido(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CUENTA);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<EstadoPersistidoCuenta>;
      if (parsed.email && typeof parsed.email === 'string') {
        this.correoGuardado = parsed.email.trim() || EMAIL_INICIAL;
      }
      if (parsed.password && typeof parsed.password === 'string') {
        this.passwordGuardada = parsed.password;
      }
      this.editEmail = this.correoGuardado;

      if (parsed.sesionActiva) {
        this.usuarioActual.set(this.construirUsuarioReal());
      }
    } catch {
      // Si localStorage no está disponible, se usan los valores por defecto
    }
  }

  private guardarEstadoPersistido(sesionActiva: boolean): void {
    try {
      const payload: EstadoPersistidoCuenta = {
        email: this.correoGuardado,
        password: this.passwordGuardada,
        sesionActiva
      };
      localStorage.setItem(STORAGE_KEY_CUENTA, JSON.stringify(payload));
    } catch {
      // Ignorar errores de cuota o modo privado restrictivo
    }
  }

  private construirUsuarioReal(): UsuarioSesion {
    return {
      nombre: PERFIL_REAL.nombre,
      handle: PERFIL_REAL.handle,
      email: this.correoGuardado,
      rol: PERFIL_REAL.rol
    };
  }

  private normalizarHora(horaRaw?: string): string {
    const valor = (horaRaw || '').trim();
    if (!valor) return '09:00';

    if (valor.includes(':')) {
      const [h, m] = valor.split(':');
      return `${h.padStart(2, '0')}:${(m || '00').padStart(2, '0')}`;
    }

    const matchNumero = valor.match(/\d+/);
    if (matchNumero) {
      const num = Number(matchNumero[0]);
      if (!Number.isNaN(num)) {
        const horaAjustada = num >= 1 && num <= 7 ? num + 12 : num;
        const clamped = Math.min(Math.max(horaAjustada, 0), 23);
        return `${String(clamped).padStart(2, '0')}:00`;
      }
    }

    return '09:00';
  }

  private calcularPrecioServicio(servicioRaw?: string): number {
    const clave = (servicioRaw || '').trim().toLowerCase();
    if (PRECIOS_SERVICIO[clave]) {
      return PRECIOS_SERVICIO[clave];
    }
    if (clave.includes('combo') || (clave.includes('corte') && clave.includes('barba'))) {
      return 16000;
    }
    if (clave.includes('fade') || clave.includes('diseño')) {
      return 13500;
    }
    if (clave.includes('barba')) {
      return 10000;
    }
    return 12000;
  }

  private sincronizarTurnosDesdeApi(): void {
    this.apiService.getBarberos().subscribe({
      next: (barberos: Barbero[]) => {
        const mapa: Record<string, string> = {};
        barberos.forEach(b => {
          if (b.id) {
            mapa[String(b.id)] = `${b.Nombre} ${b.Apellido}`.trim();
          }
        });
        this.barberosMap = mapa;
        this.cargarTurnosApi();
      },
      error: () => {
        this.cargarTurnosApi();
      }
    });
  }

  private cargarTurnosApi(): void {
    this.apiService.getTurnos().subscribe({
      next: (remotos: Turno[]) => {
        const mapeados: TurnoDia[] = remotos.map((t, index) => {
          const id = t.id ? String(t.id) : String(index + 100);
          return {
            id,
            hora: this.normalizarHora(t.Hora),
            cliente: `${t.Nombre || ''} ${t.Apellido || ''}`.trim() || 'Cliente',
            servicio: t.Servicio || 'Servicio de barbería',
            barbero: this.barberosMap[String(t.Barbero)] || t.Barbero || 'Barbero',
            silla: `Silla ${((index % 3) + 1).toString().padStart(2, '0')}`,
            duracionMin: 40,
            precio: this.calcularPrecioServicio(t.Servicio),
            estado: this.estadosGuardados[id] ?? 'Pendiente'
          };
        });

        const localesConEstado = TURNOS_HOY.map(t => ({
          ...t,
          estado: this.estadosGuardados[t.id] ?? t.estado
        }));

        const combinados = [...localesConEstado, ...mapeados].sort((a, b) =>
          a.hora.localeCompare(b.hora)
        );
        this.turnos.set(combinados);
      },
      error: () => {
        // Si falla la red, mantiene los turnos locales ya cargados
      }
    });
  }

  setFiltroEstado(estado: 'Todos' | EstadoTurno): void {
    this.filtroEstado.set(estado);
  }

  setFiltroBarbero(barbero: string): void {
    this.filtroBarbero.set(barbero);
  }

  onBuscar(event: Event): void {
    this.busqueda.set((event.target as HTMLInputElement).value);
  }

  cambiarEstado(id: string, estado: EstadoTurno, event?: Event): void {
    event?.stopPropagation();
    (event?.currentTarget as HTMLElement | undefined)?.blur();
    if (!this.puedeProcesarAccionTurno(id)) return;

    this.turnos.update(lista => {
      const actualizada = lista.map(item =>
        item.id === id && item.estado !== estado ? { ...item, estado } : item
      );
      this.guardarEstadosTurnosPersistidos(actualizada);
      return actualizada;
    });
  }

  revertirEstado(id: string, estadoDestino?: EstadoTurno, event?: Event): void {
    event?.stopPropagation();
    (event?.currentTarget as HTMLElement | undefined)?.blur();
    if (!this.puedeProcesarAccionTurno(id)) return;

    const secuenciaAnterior: Record<EstadoTurno, EstadoTurno> = {
      Completado: 'En silla',
      'En silla': 'Confirmado',
      Confirmado: 'Pendiente',
      Pendiente: 'Pendiente'
    };

    this.turnos.update(lista => {
      const actualizada = lista.map(item => {
        if (item.id !== id) return item;
        const siguiente = estadoDestino ?? secuenciaAnterior[item.estado];
        return item.estado !== siguiente ? { ...item, estado: siguiente } : item;
      });
      this.guardarEstadosTurnosPersistidos(actualizada);
      return actualizada;
    });
  }

  resetearEstadosTurnos(): void {
    this.estadosGuardados = {};
    try {
      localStorage.removeItem(STORAGE_KEY_ESTADOS);
    } catch {
      // Ignorar si no está disponible
    }
    this.ngOnInit();
  }

  // --- Login, Acceso Demo y cierre de sesión ---
  abrirModalLogin(): void {
    this.errorLogin.set(null);
    this.mostrarPasswordLogin.set(false);
    this.loginIdentificador = '';
    this.loginPassword = '';
    this.modalLoginAbierto.set(true);
  }

  cerrarModalLogin(): void {
    this.modalLoginAbierto.set(false);
  }

  iniciarDemo(): void {
    this.errorLogin.set(null);
    const usuarioDemo = this.construirUsuarioReal();
    this.usuarioActual.set(usuarioDemo);
    this.guardarEstadoPersistido(true);
    this.modalLoginAbierto.set(false);
  }

  iniciarSesion(): void {
    this.errorLogin.set(null);
    const id = this.loginIdentificador.trim().toLowerCase();
    const pass = this.loginPassword;

    if (!id || !pass) {
      this.errorLogin.set('Ingresá tu usuario o correo y tu contraseña.');
      return;
    }

    const identificadoresValidos = new Set([
      'alanabalos',
      '@alanabalos',
      this.correoGuardado.toLowerCase(),
      PERFIL_REAL.nombre.toLowerCase()
    ]);

    if (!identificadoresValidos.has(id)) {
      this.errorLogin.set(
        `Usuario o correo no reconocido. Usá ${PERFIL_REAL.handle} o ${this.correoGuardado}, o tocá "Acceso Demo".`
      );
      return;
    }

    if (pass !== this.passwordGuardada) {
      this.errorLogin.set(
        `Contraseña incorrecta. Probá con "${this.passwordGuardada}" o tocá "Acceso Demo".`
      );
      return;
    }

    this.usuarioActual.set(this.construirUsuarioReal());
    this.guardarEstadoPersistido(true);
    this.modalLoginAbierto.set(false);
  }

  cerrarSesion(): void {
    this.usuarioActual.set(null);
    this.modalCuentaAbierto.set(false);
    this.guardarEstadoPersistido(false);
  }

  // --- Edición de correo y contraseña (solo estando logueado) ---
  abrirModalCuenta(tab: 'usuario' | 'password' = 'usuario'): void {
    const user = this.usuarioActual();
    if (!user) return;

    this.editNombre = PERFIL_REAL.nombre;
    this.editHandle = PERFIL_REAL.handle;
    this.editEmail = this.correoGuardado;
    this.passwordActual = '';
    this.passwordNueva.set('');
    this.passwordConfirmar = '';
    this.mostrarPasswordActual.set(false);
    this.mostrarPasswordNueva.set(false);
    this.mostrarPasswordConfirmar.set(false);
    this.mensajeGuardado.set(null);
    this.errorCuenta.set(null);
    this.tabCuenta.set(tab);
    this.modalCuentaAbierto.set(true);
  }

  cerrarModalCuenta(): void {
    this.modalCuentaAbierto.set(false);
  }

  guardarUsuario(): void {
    const user = this.usuarioActual();
    if (!user) return;

    this.errorCuenta.set(null);
    this.mensajeGuardado.set(null);

    const emailLimpio = this.editEmail.trim();
    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpio);

    if (!emailLimpio || !emailValido) {
      this.errorCuenta.set('Ingresá un correo electrónico válido.');
      return;
    }

    this.correoGuardado = emailLimpio;
    this.editEmail = emailLimpio;
    this.usuarioActual.set(this.construirUsuarioReal());
    this.guardarEstadoPersistido(true);

    this.mensajeGuardado.set('Correo electrónico guardado en el navegador correctamente.');
  }

  guardarPassword(): void {
    this.errorCuenta.set(null);
    this.mensajeGuardado.set(null);

    const nuevaClave = this.passwordNueva();

    if (this.passwordActual !== this.passwordGuardada) {
      this.errorCuenta.set('La contraseña actual no es correcta.');
      return;
    }

    const req = this.requisitosPassword();
    if (!req.valida) {
      this.errorCuenta.set(
        'La nueva contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula y un número.'
      );
      return;
    }

    if (nuevaClave !== this.passwordConfirmar) {
      this.errorCuenta.set('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    this.passwordGuardada = nuevaClave;
    this.guardarEstadoPersistido(true);
    this.passwordActual = '';
    this.passwordNueva.set('');
    this.passwordConfirmar = '';
    this.mensajeGuardado.set('Contraseña actualizada y guardada en el navegador.');
  }
}
