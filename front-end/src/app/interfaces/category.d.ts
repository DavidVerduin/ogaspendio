export interface ICategory extends ICategoryPost {
  id: string;
}

export interface ICategoryPost {
  name: string;
  /** The name of the icon in material icons library */
  icon: string;
  /** In Hexadecimal. Ex: #fabada */
  color: string;
}