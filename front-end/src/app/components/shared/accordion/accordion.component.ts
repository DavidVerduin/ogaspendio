import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-accordion',
  standalone: true,
  imports: [],
  templateUrl: './accordion.component.html',
  styleUrl: './accordion.component.scss'
})
export class AccordionComponent {
  opened = input<boolean>(true);
  openedChange = output<boolean>();
  title = input<string>('');
}
