import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { HttpClient } from '@angular/common/http';
import { WeatherService } from '../services/weather.service';

export interface Turno {
  id: string;
  Nombre: string;
  Apellido: string;
  Barbero: string;
  Servicio: string;
  Fecha: string;
  Hora: string;
}

export interface Barbero {
  id?: string;
  Nombre?: string;
  Apellido?: string;
  nombre?: string;
  apellido?: string;
  especialidad?: string;
  Especialidad?: string;
}

@Component({
  selector: 'app-turnos',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule],
  templateUrl: './turnos.component.html',
  styleUrls: ['./turnos.component.scss']
})
export class TurnosComponent implements OnInit {
  turnos: Turno[] = [];
  barberosMap: { [key: string]: string } = {};
  errorMensaje: string = '';
  currentTemp: number | null = null;

  // URL MockAPI
  private apiUrl = 'https://6a8da136baf2ac84246d4bb1.mockapi.io/api/v1';

  constructor(
    private http: HttpClient,
    private weatherService: WeatherService
  ) {}

  ngOnInit(): void {
    // 1. Obtener clima de la API externa
    this.weatherService.getCurrentWeather().subscribe({
      next: (data) => {
        if (data && data.current_weather) {
          this.currentTemp = data.current_weather.temperature;
        }
      },
      error: (err) => console.error('Error al obtener el clima externo:', err)
    });

    // 2. Cargar barberos y turnos desde MockAPI
    this.cargarBarberosYTurnos();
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

  cargarBarberosYTurnos(): void {
    // Primero cargamos los barberos para armar el mapa de IDs a Nombres
    this.http.get<Barbero[]>(`${this.apiUrl}/Barberos`).subscribe({
      next: (barberos) => {
        const mapa: { [key: string]: string } = {};
        barberos.forEach((b) => {
          if (b.id !== undefined && b.id !== null) {
            const nombre = (b.Nombre ?? b.nombre ?? '').trim();
            const apellido = (b.Apellido ?? b.apellido ?? '').trim();
            const nombreCompleto = `${nombre} ${apellido}`.trim();
            if (nombreCompleto) {
              mapa[String(b.id)] = nombreCompleto;
            }
          }
        });
        this.barberosMap = mapa;
        this.cargarTurnos();
      },
      error: (err) => {
        console.error('Error al cargar barberos', err);
        this.cargarTurnos();
      }
    });
  }

  cargarTurnos(): void {
    this.http.get<Turno[]>(`${this.apiUrl}/Turnos`).subscribe({
      next: (data) => {
        this.turnos = data.map((t) => ({
          ...t,
          Hora: this.normalizarHora(t.Hora)
        }));
        this.errorMensaje = '';
      },
      error: (err) => {
        console.error('Error al cargar los turnos', err);
        this.errorMensaje = 'No se pudieron cargar los turnos desde el servidor.';
      }
    });
  }

  nombreBarbero(barberoId: string): string {
    const clave = String(barberoId ?? '').trim();
    if (!clave || clave === 'undefined' || clave === 'null') {
      return 'Sin asignar';
    }
    return this.barberosMap[clave] || clave;
  }

  cancelarTurno(id: string): void {
    if (confirm('¿Estás seguro de que deseas cancelar este turno?')) {
      this.http.delete(`${this.apiUrl}/Turnos/${id}`).subscribe({
        next: () => {
          this.turnos = this.turnos.filter((t) => t.id !== id);
        },
        error: (err) => {
          console.error('Error al eliminar el turno', err);
          this.errorMensaje = 'No se pudo eliminar el turno.';
        }
      });
    }
  }
}