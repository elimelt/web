// build.mjs generates this module from the directories in components/.
declare module "mdx:components" {
  export interface Component {
    /** The figure's full markup, rendered at build time. */
    render: (props: Record<string, unknown>) => string;
    /** The directory name; the page loads /static/mdx/<module>.js. Null for a
     * static figure, which has no client.ts and loads no script. */
    module: string | null;
  }
  export const components: Record<string, Component>;
}
