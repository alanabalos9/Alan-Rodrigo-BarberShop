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

  readonly urlActual = signal<string>('/');
  readonly filtroEstado = signal<'Todos' | EstadoTurno>('Todos');
  readonly filtroBarbero = signal<string>('Todos');
  readonly busqueda = signal<string>('');

  // Sesión de usuario: arranca sin nadie logueado
  readonly usuarioActual = signal<UsuarioSesion | null>(null);
  readonly estaLogueado = computed(() => this.usuarioActual() !== null);

  // Modal de inicio de sesión
  readonly modalLoginAbierto = signal<boolean>(false);
  readonly errorLogin = signal<string | null>(null);
  loginIdentificador = '';
  loginPassword = '';
  private passwordGuardada = 'Admin1234';

  // Modal / panel de edición de usuario y contraseña
  readonly modalCuentaAbierto = signal<boolean>(false);
  readonly tabCuenta = signal<'usuario' | 'password'>('usuario');
  readonly mensajeGuardado = signal<string | null>(null);
  readonly errorCuenta = signal<string | null>(null);

  // Campos del formulario de edición
  editNombre = '';
  editHandle = '';
  editEmail = '';

  // Campos de cambio de contraseña
  passwordActual = '';
  passwordNueva = '';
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

  readonly fuerzaPassword = computed(() => {
    const p = this.passwordNueva;
    if (!p) return { nivel: 0, texto: 'Ingresá una contraseña', clase: '' };
    let puntos = 0;
    if (p.length >= 8) puntos++;
    if (/[A-Z]/.test(p)) puntos++;
    if (/[0-9]/.test(p)) puntos++;
    if (/[^A-Za-z0-9]/.test(p)) puntos++;

    if (puntos <= 1) return { nivel: 1, texto: 'Débil', clase: 'weak' };
    if (puntos <= 2) return { nivel: 2, texto: 'Media', clase: 'medium' };
    if (puntos === 3) return { nivel: 3, texto: 'Fuerte', clase: 'strong' };
    return { nivel: 4, texto: 'Muy segura', clase: 'very-strong' };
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
    this.urlActual.set(this.router.url || '/');
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => {
        this.urlActual.set(e.urlAfterRedirects);
        const ruta = e.urlAfterRedirects.split('?')[0];
        if (ruta === '' || ruta === '/') {
          this.sincronizarTurnosDesdeApi();
        }
      });
  }

  ngOnInit(): void {
    const ordenados = [...TURNOS_HOY].sort((a, b) => a.hora.localeCompare(b.hora));
    this.turnos.set(ordenados);
    this.sincronizarTurnosDesdeApi();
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
        const mapeados: TurnoDia[] = remotos.map((t, index) => ({
          id: t.id ? String(t.id) : String(index + 100),
          hora: this.normalizarHora(t.Hora),
          cliente: `${t.Nombre || ''} ${t.Apellido || ''}`.trim() || 'Cliente',
          servicio: t.Servicio || 'Servicio de barbería',
          barbero: this.barberosMap[String(t.Barbero)] || t.Barbero || 'Barbero',
          silla: `Silla ${((index % 3) + 1).toString().padStart(2, '0')}`,
          duracionMin: 40,
          precio: this.calcularPrecioServicio(t.Servicio),
          estado: 'Pendiente'
        }));

        const combinados = [...TURNOS_HOY, ...mapeados].sort((a, b) =>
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

  cambiarEstado(id: string, estado: EstadoTurno): void {
    this.turnos.update(lista =>
      lista.map(item => (item.id === id ? { ...item, estado } : item))
    );
  }

  // --- Login y cierre de sesión ---
  abrirModalLogin(): void {
    this.errorLogin.set(null);
    this.loginIdentificador = '';
    this.loginPassword = '';
    this.modalLoginAbierto.set(true);
  }

  cerrarModalLogin(): void {
    this.modalLoginAbierto.set(false);
  }

  iniciarSesion(): void {
    this.errorLogin.set(null);
    const id = this.loginIdentificador.trim();
    const pass = this.loginPassword;

    if (!id || !pass) {
      this.errorLogin.set('Ingresá tu usuario o correo y tu contraseña.');
      return;
    }

    if (pass !== this.passwordGuardada) {
      this.errorLogin.set('Contraseña incorrecta. Probá con "Admin1234" o la contraseña actualizada.');
      return;
    }

    const baseNombre = id.includes('@') ? id.split('@')[0] : id;
    const handleLimpio = baseNombre.toLowerCase().replace(/[^a-z0-9._]/g, '') || 'usuario';

    this.usuarioActual.set({
      nombre: baseNombre,
      handle: id.startsWith('@') ? id : `@${handleLimpio}`,
      email: id.includes('@') ? id : `${handleLimpio}@barbershop.studio`,
      rol: 'Administrador de Barbería'
    });

    this.modalLoginAbierto.set(false);
  }

  cerrarSesion(): void {
    this.usuarioActual.set(null);
    this.modalCuentaAbierto.set(false);
  }

  // --- Edición de usuario y contraseña (solo estando logueado) ---
  abrirModalCuenta(tab: 'usuario' | 'password' = 'usuario'): void {
    const user = this.usuarioActual();
    if (!user) return;

    this.editNombre = user.nombre;
    this.editHandle = user.handle;
    this.editEmail = user.email;
    this.passwordActual = '';
    this.passwordNueva = '';
    this.passwordConfirmar = '';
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

    if (!this.editNombre.trim() || !this.editEmail.trim()) {
      this.errorCuenta.set('Completá el nombre y el correo del usuario.');
      return;
    }

    this.usuarioActual.set({
      ...user,
      nombre: this.editNombre.trim(),
      handle: this.editHandle.trim() || user.handle,
      email: this.editEmail.trim()
    });

    this.mensajeGuardado.set('Datos del usuario actualizados correctamente.');
  }

  guardarPassword(): void {
    this.errorCuenta.set(null);
    this.mensajeGuardado.set(null);

    if (this.passwordActual !== this.passwordGuardada) {
      this.errorCuenta.set('La contraseña actual no es correcta.');
      return;
    }
    if (this.passwordNueva.length < 8) {
      this.errorCuenta.set('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (this.passwordNueva !== this.passwordConfirmar) {
      this.errorCuenta.set('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    this.passwordGuardada = this.passwordNueva;
    this.passwordActual = '';
    this.passwordNueva = '';
    this.passwordConfirmar = '';
    this.mensajeGuardado.set('Contraseña actualizada con éxito.');
  }
}