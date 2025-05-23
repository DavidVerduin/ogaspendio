import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SpendStatisticsComponent } from './spend-statistics.component';

describe('SpendStatisticsComponent', () => {
  let component: SpendStatisticsComponent;
  let fixture: ComponentFixture<SpendStatisticsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SpendStatisticsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SpendStatisticsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
