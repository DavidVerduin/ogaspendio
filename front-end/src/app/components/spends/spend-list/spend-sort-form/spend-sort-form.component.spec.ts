import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SpendSortFormComponent } from './spend-sort-form.component';

describe('SpendSortFormComponent', () => {
  let component: SpendSortFormComponent;
  let fixture: ComponentFixture<SpendSortFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SpendSortFormComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SpendSortFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
