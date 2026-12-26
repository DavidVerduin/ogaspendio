import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { inkOn } from '@shared/src/format.js';
import { Icon } from './icon';
import { PICKABLE } from './icons';

const COLORS: [string, string][] = [['#2e9e6b', 'Verde'], ['#6fa83a', 'Lima'], ['#9a8b2f', 'Oliva'], ['#e0a526', 'Mostaza'], ['#e8703a', 'Naranja'], ['#d9506b', 'Rojo'], ['#e2679f', 'Rosa'], ['#b553c4', 'Magenta'], ['#7a6ad8', 'Violeta'], ['#4a7fd6', 'Azul'], ['#2ba5b5', 'Turquesa'], ['#8a6d4f', 'Marrón'], ['#6f7c86', 'Gris'], ['#34454f', 'Pizarra']];
/** Cómo se llama cada icono, en el mismo orden que PICKABLE: lo leen los lectores de pantalla. */
const NAMES = 'Compra,Restaurante,Pizza,Café,Cerveza,Helado,Casa,Sofá,Luz,Agua,Gas,Wifi,Teléfono,Recibo,Obras,Reparaciones,Autobús,Tren,Coche,Gasolina,Bicicleta,Avión,Salud,Médico,Medicinas,Gimnasio,Peluquería,Ropa,Bolsa,Cine,Música,Auriculares,Videojuegos,Entradas,Libros,Estudios,Arte,Fotografía,Ordenador,Regalo,Tarta,Bebé,Familia,Mascotas,Flores,Plantas,Varios,Trabajo,Hucha,Monedas,Mano con monedas,Billete,Inversión,Banco,Cartera,Tarjeta'.split(',');
/** Color e icono de una categoría o de una cuenta. */
@Component({
  selector: 'look-picker', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="colors" role="radiogroup" aria-label="Color">@for (c of colors; track c[0]) { <button type="button" role="radio" [attr.aria-checked]="color() === c[0]" [attr.aria-label]="c[1]" [style.background]="c[0]" (click)="color.set(c[0])"></button> }</div>
    <div class="icons" role="radiogroup" aria-label="Icono">@for (i of icons; track i; let n = $index) { <button type="button" role="radio" [attr.aria-checked]="icon() === i" [attr.aria-label]="names[n]" [title]="names[n]" [style.background]="icon() === i ? color() : null" [style.color]="icon() === i ? ink() : null" (click)="icon.set(i)"><ui-icon [name]="i"/></button> }</div>`,
  styles: `:host{display:grid;gap:1rem} .colors,.icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:.4rem} button{border:0;border-radius:14px;height:46px;display:grid;place-items:center;background:var(--raised);color:var(--text)} .colors [aria-checked=true]{outline:3px solid var(--text);outline-offset:2px} .icons{max-height:min(46dvh,380px);overflow-y:auto;padding:3px;overscroll-behavior:contain}`,
})
export class LookPicker { readonly color = model.required<string>(); readonly icon = model.required<string>(); readonly colors = COLORS; readonly names = NAMES; readonly icons = Object.keys(PICKABLE); readonly ink = computed(() => inkOn(this.color())); }
