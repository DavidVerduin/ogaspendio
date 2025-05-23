import { Component, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';

@Component({
  selector: 'app-spend-sort-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NgSelectModule
  ],
  templateUrl: './spend-sort-form.component.html',
  styleUrl: './spend-sort-form.component.scss'
})
export class SpendSortFormComponent implements OnInit {
  public onFormChange = output<ISpendSortForm>();

  public form = new FormGroup({
    field: new FormControl<string | null>(null),
    direction: new FormControl<'asc' | 'desc' | null>(null),
  })

  public fields = signal<{id: string, description: string}[]>([]);
  public directions = signal<{id: 'asc' | 'desc', description: string}[]>([]);

  ngOnInit(): void {
    this.fields.set([
      { id: 'name', description: 'Nombre' },
      { id: 'dateTime', description: 'Fecha' },
      { id: 'categoryId', description: 'Categoría' },
      { id: 'amount', description: 'Cantidad' }
    ]);

    this.directions.set([
      {id: 'asc', description: 'Ascendente'},
      {id: 'desc', description: 'Descendente'}
    ]);

    this.form.valueChanges.subscribe(() => {
      this.onFormChange.emit({
        field: this.form.value.field || null,
        direction: this.form.value.direction || null,
      });
    });
  }
}

export interface ISpendSortForm {
  field: string | null;
  direction: 'asc' | 'desc' | null;
}