import { Component, input, output } from '@angular/core';
import { ISpend } from '../../../interfaces/spend';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-spend-card',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink
  ],
  templateUrl: './spend-card.component.html',
  styleUrl: './spend-card.component.scss'
})
export class SpendCardComponent {
  public spend = input.required<ISpend>();
  public onDeleteSpend = output<string>();


  public deleteSpend(id: string): void {
    this.onDeleteSpend.emit(id);
  }
}
