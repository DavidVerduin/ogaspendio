import { Component, computed, input, Signal } from '@angular/core';
import { ISpend } from '../../../../interfaces/spend';
import { CurrencyPipe } from '@angular/common';
import { SpendCardComponent } from '../../spend-card/spend-card.component';

/**
 * Component to display spend statistics.
 * It shows the most expensive spend, total amount spent, average amount spent,
 * total number of spends, and average amount spent per day.
 * It uses Angular's signal and computed properties for reactivity.
 */
@Component({
  selector: 'app-spend-statistics',
  standalone: true,
  imports: [
    CurrencyPipe,
    SpendCardComponent
  ],
  templateUrl: './spend-statistics.component.html',
  styleUrl: './spend-statistics.component.scss'
})
export class SpendStatisticsComponent {
  public spends = input.required<ISpend[]>();

  public mostExpensiveSpend: Signal<ISpend | null> = computed(() => {
    if (this.spends().length === 0) return null;

    return this.spends().reduce((prev, current) => {
      return (prev.amount > current.amount) ? prev : current;
    });
  });

  public totalAmount: Signal<number> = computed(() => {
    return this.spends().reduce((acc, spend) => {
      return acc + spend.amount;
    }, 0);
  });

  public averageAmount: Signal<number> = computed(() => {
    if (this.spends().length === 0) return 0;

    return this.totalAmount() / this.spends().length;
  });

  public totalSpends: Signal<number> = computed(() => {
    return this.spends().length;
  });

  public averageDayAmmount: Signal<number> = computed(() => {
    if (this.spends().length === 0) return 0;

    const days = this.spends().reduce((acc, spend) => {
      const date = new Date(spend.dateTime);
      return acc + date.getDate();
    }, 0);

    return days / this.spends().length;
  });
}
