import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SpendFilterFormComponent } from './spend-filter-form.component';

describe('SpendFilterFormComponent', () => {
  let component: SpendFilterFormComponent;
  let fixture: ComponentFixture<SpendFilterFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SpendFilterFormComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SpendFilterFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
