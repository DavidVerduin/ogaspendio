import { Component, inject, OnInit, signal } from '@angular/core';
import { AccordionComponent } from "../../shared/accordion/accordion.component";
import { ISpendFilterForm, SpendFilterFormComponent } from "./spend-filter-form/spend-filter-form.component";
import { SpendsService } from '../../../services/spends/spends.service';
import { ISpend } from '../../../interfaces/spend';
import { SpendCardComponent } from "../spend-card/spend-card.component";
import { SpendStatisticsComponent } from "./spend-statistics/spend-statistics.component";
import { ISpendSortForm, SpendSortFormComponent } from "./spend-sort-form/spend-sort-form.component";
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-spend-list',
  standalone: true,
  imports: [
    RouterLink,
    AccordionComponent,
    SpendFilterFormComponent,
    SpendCardComponent,
    SpendStatisticsComponent,
    SpendSortFormComponent
],
  templateUrl: './spend-list.component.html',
  styleUrl: './spend-list.component.scss'
})
export class SpendListComponent implements OnInit {
  private spendsService = inject(SpendsService);

  public accordionsOpened = {
    filters: false,
    sort: false,
    statistics: true,
    spends: true
  }

  public spends = signal<ISpend[]>([]);
  public filteredSpends = signal<ISpend[]>([]);

  private savedFilters = signal<ISpendFilterForm>({
    spendName: null,
    day: null,
    month: null,
    year: null,
    categoryId: null
  });

  private savedSort = signal<ISpendSortForm>({
    field: null,
    direction: null
  });

  public ngOnInit(): void {
    this.spendsService.getAll().subscribe({
      next: (spends) => {
        this.spends.set(spends);
        this.filteredSpends.set(spends);
      },
      error: (err) => {
        this.spends.set([]);
        this.filteredSpends.set([]);
      }
    });
  }

  public onChangeFilters(filters: ISpendFilterForm): void {
    this.savedFilters.set(filters);
    this.filteredSpends.set(this.applyFilterAndSort(filters, this.savedSort()));
  }

  public onChangeSort (sort: ISpendSortForm): void {
    this.savedSort.set(sort);
    this.filteredSpends.set(this.applyFilterAndSort(this.savedFilters(), sort));
  }

  private applyFilterAndSort(filters: ISpendFilterForm, sort: ISpendSortForm): ISpend[] {
    const filteredSpends = this.getFilteredSpends(this.spends(), filters);
    if (sort.field === null || sort.direction === null) {
      return filteredSpends;
    }
    return [...filteredSpends].sort((a, b) => {
      if (sort.direction === 'asc') {
        return a[sort.field! as keyof ISpend] > b[sort.field! as keyof ISpend] ? 1 : -1;
      } else {
        return a[sort.field! as keyof ISpend] < b[sort.field! as keyof ISpend] ? 1 : -1;
      }
    });
  }

  private getFilteredSpends = (spends: ISpend[], filters: ISpendFilterForm): ISpend[] => {
    return spends.filter((spend) => {
      const spendName = filters.spendName ? spend.name.toLowerCase().includes(filters.spendName.toLowerCase()) : true;
      const day = filters.day ? new Date(spend.dateTime).getDate() === filters.day : true;
      const month = filters.month ? new Date(spend.dateTime).getMonth() + 1 === filters.month : true;
      const year = filters.year ? new Date(spend.dateTime).getFullYear() === filters.year : true;
      const categoryId = filters.categoryId ? spend.categoryId === filters.categoryId : true;

      return spendName && day && month && year && categoryId;
    });
  }
}
