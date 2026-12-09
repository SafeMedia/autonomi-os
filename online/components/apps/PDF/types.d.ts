export type MetadataInfo = { Title?: string };

declare module "print-js" {
  const printJs: (options: {
    base64: boolean;
    printable: string;
    type: "pdf";
  }) => void;

  export default printJs;
}
