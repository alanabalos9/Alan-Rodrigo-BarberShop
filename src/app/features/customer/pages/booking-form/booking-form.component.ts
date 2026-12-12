import { Component, Injectable, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  DateAdapter,
  MAT_DATE_FORMATS,
  MAT_DATE_LOCALE,
  MAT_NATIVE_DATE_FORMATS,
  MatNativeDateModule,
  NativeDateAdapter
} from '@angular/material/core';
import { ApiService, Barbero, Turno } from '../../../../services/api.service';

@Injectable()
export class EsArDateAdapter extends NativeDateAdapter {
  override getDayOfWeekNames(style: 'long' | 'short' | 'narrow'): string[] {
    if (style === 'narrow') {
      return ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    }
    if (style === 'short') {
      return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    }
    return ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  }

  override getMonthNames(style: 'long' | 'short' | 'narrow'): string[] {
    if (style === 'narrow') {
      return ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    }
    if (style === 'short') {
      return ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    }
    return [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
  }

  override getFirstDayOfWeek(): number {
    return 1; // Lunes
  }

  override parse(value: any): Date | null {
    if (typeof value === 'string') {
      const limpio = value.trim();
      const partes = limpio.split('/');
      if (partes.length === 3) {
        const dia = Number(partes[0]);
        const mes = Number(partes[1]) - 1;
        const anio = Number(partes[2]);
        if (!Number.isNaN(dia) && !Number.isNaN(mes) && !Number.isNaN(anio) && anio >= 1900) {
          const fecha = new Date(anio, mes, dia);
          return fecha.getFullYear() === anio && fecha.getMonth() === mes && fecha.getDate() === dia
            ? fecha
            : null;
        }
      }
    }
    return super.parse(value);
  }

  override format(date: Date, displayFormat: Object): string {
    if (!date || Number.isNaN(date.getTime())) return '';
    if (displayFormat === MAT_NATIVE_DATE_FORMATS.display.dateInput) {
      const dia = String(date.getDate()).padStart(2, '0');
      const mes = String(date.getMonth() + 1).padStart(2, '0');
      const anio = date.getFullYear();
      return `${dia}/${mes}/${anio}`;
    }
    return super.format(date, displayFormat);
  }
}

@Component({
  selector: 'app-booking-form',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-AR' },
    { provide: DateAdapter, useClass: EsArDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: MAT_NATIVE_DATE_FORMATS }
  ],
  templateUrl: './booking-form.component.html',
  styleUrls: ['./booking-form.component.scss']
})
export class BookingFormComponent implements OnInit {
  bookingForm: FormGroup;

  barberos: Barbero[] = [];
  servicios: string[] = ['Corte Clásico', 'Corte + Barba', 'Barba', 'Diseño / Fade', 'Corte Niño'];
  horariosBase: string[] = [
    '09:00', '10:00', '11:00', '12:00', '13:00',
    '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'
  ];
  horariosDisponibles: string[] = [];
  cargandoHorarios = false;
  enviando = false;
  turnoConfirmado = false;
  ultimoTurnoCreado: Turno | null = null;
  errorMensaje = '';
  minFechaDate: Date;

  constructor(private fb: FormBuilder, private apiService: ApiService) {
    const hoy = new Date();
    this.minFechaDate = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

    this.bookingForm = this.fb.group({
      Nombre: ['', [Validators.required, Validators.minLength(2)]],
      Apellido: ['', [Validators.required, Validators.minLength(2)]],
      DNI: ['', [Validators.required, Validators.pattern(/^[0-9]{7,8}$/)]],
      Telefono: ['', Validators.required],
      Barbero: ['', Validators.required],
      Servicio: ['', Validators.required],
      Fecha: [null, Validators.required],
      Hora: ['', Validators.required]
    });
  }

  ngOnInit(): void {
    this.apiService.getBarberos().subscribe({
      next: (data: Barbero[]) => (this.barberos = data),
      error: () => (this.errorMensaje = 'No se pudieron cargar los barberos.')
    });

    this.bookingForm.get('Barbero')?.valueChanges.subscribe(() => this.actualizarHorariosDisponibles());
    this.bookingForm.get('Fecha')?.valueChanges.subscribe(() => this.actualizarHorariosDisponibles());
  }

  private formatearFechaISO(valor: Date | string | null): string {
    if (!valor) return '';
    if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
      const anio = valor.getFullYear();
      const mes = String(valor.getMonth() + 1).padStart(2, '0');
      const dia = String(valor.getDate()).padStart(2, '0');
      return `${anio}-${mes}-${dia}`;
    }
    if (typeof valor === 'string') {
      return valor.includes('T') ? valor.split('T')[0] : valor.trim();
    }
    return '';
  }

  actualizarHorariosDisponibles(): void {
    const barberoId = this.bookingForm.get('Barbero')?.value;
    const fechaISO = this.formatearFechaISO(this.bookingForm.get('Fecha')?.value);

    this.bookingForm.get('Hora')?.setValue('');
    this.horariosDisponibles = [];

    if (!barberoId || !fechaISO) return;

    this.cargandoHorarios = true;
    this.apiService.getTurnos().subscribe({
      next: (turnos: Turno[]) => {
        const ocupados = turnos
          .filter(
            t =>
              String(t.Barbero) === String(barberoId) &&
              this.formatearFechaISO(t.Fecha) === fechaISO
          )
          .map(t => t.Hora);

        this.horariosDisponibles = this.horariosBase.filter(h => !ocupados.includes(h));
        this.cargandoHorarios = false;
      },
      error: () => {
        this.errorMensaje = 'No se pudieron consultar los turnos.';
        this.cargandoHorarios = false;
      }
    });
  }

  onSubmit(): void {
    if (this.bookingForm.invalid || this.enviando) {
      this.bookingForm.markAllAsTouched();
      return;
    }

    this.enviando = true;
    this.errorMensaje = '';

    const formVal = this.bookingForm.value;
    const nuevoTurno: Turno = {
      ...formVal,
      Fecha: this.formatearFechaISO(formVal.Fecha)
    };

    this.apiService.crearTurno(nuevoTurno).subscribe({
      next: (creado: Turno) => {
        this.ultimoTurnoCreado = creado || nuevoTurno;
        this.turnoConfirmado = true;
        this.enviando = false;
        this.bookingForm.reset();
        this.horariosDisponibles = [];
      },
      error: () => {
        this.errorMensaje = 'No se pudo guardar el turno. Intentá nuevamente.';
        this.enviando = false;
      }
    });
  }

  nombreBarberoSeleccionado(barberoId?: string): string {
    if (!barberoId) return '';
    const encontrado = this.barberos.find(b => String(b.id) === String(barberoId));
    return encontrado ? `${encontrado.Nombre} ${encontrado.Apellido}` : barberoId;
  }
}
