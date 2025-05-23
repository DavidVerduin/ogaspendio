import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CanvasJSAngularChartsModule } from '@canvasjs/angular-charts';
import { SpendsService } from '../../services/spends/spends.service';
import { DashBoardService, ICategoryWithSpends } from './dashboard.service';
import { SpendCardComponent } from "../spends/spend-card/spend-card.component";
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CanvasJSAngularChartsModule,
    RouterLink,
    SpendCardComponent
],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit {
  private router = inject(Router);
  private spendsSrevice = inject(SpendsService);
  private dashBoardService = inject(DashBoardService);

  public chartTitle = signal("Mis Gastos");
  public chartData = signal<IChartDataPoint[]>([]);
  public selectedCategory = signal<ICategoryWithSpends | null>(null);
  public categoriesWithSpends = signal<ICategoryWithSpends[]>([]);
  private filterType = signal<string>("all");
  public filteredCategories = computed(() => {
    if(this.filterType() === 'selected') {
      return this.categoriesWithSpends().filter(cat => cat.id == this.selectedCategory()?.id);
    } else {
      return this.categoriesWithSpends();
    }
  });

  ngOnInit(): void {
    this.dashBoardService.getSpendsByCategories().subscribe(response => {
      this.categoriesWithSpends.set(response);
      this.chartData.set(this.transformSpendsToChatData(response));
    });
  }

  public deleteSpend(id: string): void {
    this.spendsSrevice.delete(id).subscribe(() => {
      this.categoriesWithSpends.set(this.categoriesWithSpends().map(cat => {
        cat.spends = cat.spends.filter(spend => spend.id !== id);
        return cat;
      }));
      this.chartData.set(this.transformSpendsToChatData(this.categoriesWithSpends()));
    });
  }

  private transformSpendsToChatData(categories: ICategoryWithSpends[]): IChartDataPoint[] {
    return categories.map(category => {
      const totalSpends = category.spends.reduce((acc, spend) => acc + spend.amount, 0);
      return {
        y: totalSpends,
        name: category.name,
        color: category.color,
        indexLabelFontColor: category.color,
        indexLabelLineColor: category.color,
        id: category.id // Include the category ID for further actions
      };
    });
  }

  public onClickChart(event: IChartClickEvent): void {
    const category = this.categoriesWithSpends().find(cat => cat.id == event.dataPoint.id);
    // Unselect the category if it is already selected
    if((this.selectedCategory() && this.selectedCategory()?.id == category?.id) || !category) {
      this.filterType.set('all');
      this.selectedCategory.set(null);
    } else if (category) {
      this.filterType.set('selected');
      this.selectedCategory.set(category);
    } else {
      this.filterType.set('all');
      this.selectedCategory.set(null);
    }
  }

  public logout(): void {
    localStorage.removeItem('userId');
    this.router.navigate(['/login']);
  }

}

interface IChartDataPoint {
  y: number;
  name: string;
  id: string;
  color?: string;
  indexLabelFontColor?: string;
  indexLabelLineColor?: string;
  indexLabelBackgroundColor?: string;
}

interface IChartClickEvent {
  chart: any;
  dataPoint: IChartDataPoint;
  dataPointIndex: number;
  dataSeries: any;
  dataSeriesIndex: number;
  x: number;
  y: number;
}