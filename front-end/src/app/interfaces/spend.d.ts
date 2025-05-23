export interface ISpend extends ISpendPost {
  /** The id of the spend */
  id: string;
}

export interface ISpendPost {
  /** The amount of money spent */
  amount: number;
  /** The date when the spend was made, in miliseconds */
  dateTime: number;
  /** The category of the spend */
  categoryId: string;
  /** The description of the spend */
  name: string;
  /** The user who made the spend */
  userId: string;
}