import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { ApiService, Barbero } from '../services/api.service';

@Component({
  selector: 'app-barberos-admin',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule
  ],
  templateUrl: './barberos.component.html',
  styleUrls: ['./barberos.component.scss']
})
export class BarberosComponent implements OnInit {
  private readonly maxBytesFoto = 5 * 1024 * 1024; // 5 MB antes de comprimir
  private readonly maxDimension = 320;
  private readonly tiposPermitidos = new Set(['image/jpeg', 'image/png']);

  barberos: Barbero[] = [];
  form: FormGroup;
  guardando = false;
  errorMensaje = '';
  readonly previewFoto = signal<string | null>(null);
  readonly archivoAdjuntoNombre = signal<string | null>(null);
  private fotoBase64Optimizada: string | null = null;

  constructor(private fb: FormBuilder, private apiService: ApiService) {
    this.form = this.fb.group({
      Nombre: ['', Validators.required],
      Apellido: ['', Validators.required],
      Especialidad: [''],
      FotoPerfil: ['']
    });
  }

  ngOnInit(): void {
    this.cargarBarberos();
  }

  cargarBarberos(): void {
    this.errorMensaje = '';
    this.apiService.getBarberos().subscribe({
      next: (data: Barbero[]) => {
        this.barberos = data;
      },
      error: () => {
        this.errorMensaje = 'No se pudieron cargar los barberos.';
      }
    });
  }

  onUrlInput(event: Event): void {
    this.errorMensaje = '';
    const valor = ((event.target as HTMLInputElement)?.value || '').trim();
    if (valor && !valor.startsWith('data:image/')) {
      this.fotoBase64Optimizada = null;
      this.archivoAdjuntoNombre.set(null);
    }
    this.previewFoto.set(valor || this.fotoBase64Optimizada);
  }

  onArchivoSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    this.errorMensaje = '';

    if (!archivo) return;

    if (!this.tiposPermitidos.has(archivo.type)) {
      this.errorMensaje = 'Solo se permiten imágenes en formato JPG o PNG.';
      input.value = '';
      return;
    }

    if (archivo.size > this.maxBytesFoto) {
      this.errorMensaje = 'La imagen supera el límite de 5 MB.';
      input.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) {
        this.errorMensaje = 'No se pudo leer la imagen seleccionada.';
        return;
      }

      this.comprimirImagen(dataUrl, archivo.type)
        .then(comprimida => {
          this.fotoBase64Optimizada = comprimida;
          this.archivoAdjuntoNombre.set(archivo.name);
          this.previewFoto.set(comprimida);
          this.form.patchValue({ FotoPerfil: '' });
        })
        .catch(() => {
          this.errorMensaje = 'No se pudo procesar la imagen.';
        });
    };
    reader.onerror = () => {
      this.errorMensaje = 'Ocurrió un error al cargar el archivo.';
    };
    reader.readAsDataURL(archivo);
    input.value = '';
  }

  private comprimirImagen(dataUrl: string, mimeType: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(this.maxDimension / img.width, this.maxDimension / img.height, 1);
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas context'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const outputType = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
        const calidad = outputType === 'image/jpeg' ? 0.72 : undefined;
        resolve(canvas.toDataURL(outputType, calidad));
      };
      img.onerror = () => reject(new Error('Error loading image'));
      img.src = dataUrl;
    });
  }

  limpiarFoto(): void {
    this.previewFoto.set(null);
    this.archivoAdjuntoNombre.set(null);
    this.fotoBase64Optimizada = null;
    this.errorMensaje = '';
    this.form.patchValue({ FotoPerfil: '' });
  }

  agregarBarbero(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMensaje = '';
    this.guardando = true;

    const urlManual = (this.form.value.FotoPerfil || '').trim();
    const fotoFinal = this.fotoBase64Optimizada || urlManual;

    const payload: Barbero = {
      Nombre: (this.form.value.Nombre || '').trim(),
      Apellido: (this.form.value.Apellido || '').trim(),
      Especialidad: (this.form.value.Especialidad || '').trim(),
      FotoPerfil: fotoFinal
    };

    this.apiService.crearBarbero(payload).subscribe({
      next: () => {
        this.form.reset();
        this.previewFoto.set(null);
        this.archivoAdjuntoNombre.set(null);
        this.fotoBase64Optimizada = null;
        this.guardando = false;
        this.cargarBarberos();
      },
      error: () => {
        this.errorMensaje =
          'No se pudo guardar el barbero. Si la API rechaza imágenes adjuntas, probá con una URL directa de imagen.';
        this.guardando = false;
      }
    });
  }

  eliminarBarbero(id?: string): void {
    if (!id || !confirm('¿Eliminar este barbero?')) {
      return;
    }

    this.errorMensaje = '';
    this.apiService.eliminarBarbero(id).subscribe({
      next: () => {
        this.cargarBarberos();
      },
      error: () => {
        this.errorMensaje = 'No se pudo eliminar el barbero.';
      }
    });
  }
}