import { describe, expect, it } from "vite-plus/test";
import { AtomContainer } from "../src/index.js";
import { SimpleAtomContainer } from "./SimpleAtomContainer.js";

describe("AtomContainer - Event Propagation Order Specification", () => {
  it("parent listeners run before child listeners for every registration order, because a parent re-emits a child event as soon as it receives it", () => {
    class NestedContainer extends AtomContainer {
      child = new SimpleAtomContainer();

      constructor() {
        super();
        this.connectMemberAtoms();
      }
    }

    const registrationPatterns = [
      {
        name: "parent-first",
        setup: (container: NestedContainer, eventOrder: string[]) => {
          container.on("beforeChange", () => eventOrder.push("parent-beforeChange"));
          container.on("change", () => eventOrder.push("parent-change"));
          container.child.on("beforeChange", () => eventOrder.push("child-beforeChange"));
          container.child.on("change", () => eventOrder.push("child-change"));
        },
      },
      {
        name: "child-first",
        setup: (container: NestedContainer, eventOrder: string[]) => {
          container.child.on("beforeChange", () => eventOrder.push("child-beforeChange"));
          container.child.on("change", () => eventOrder.push("child-change"));
          container.on("beforeChange", () => eventOrder.push("parent-beforeChange"));
          container.on("change", () => eventOrder.push("parent-change"));
        },
      },
      {
        name: "interleaved",
        setup: (container: NestedContainer, eventOrder: string[]) => {
          container.on("beforeChange", () => eventOrder.push("parent-beforeChange"));
          container.child.on("beforeChange", () => eventOrder.push("child-beforeChange"));
          container.on("change", () => eventOrder.push("parent-change"));
          container.child.on("change", () => eventOrder.push("child-change"));
        },
      },
    ];

    const expectedOrder = [
      "parent-beforeChange",
      "child-beforeChange",
      "parent-change",
      "child-change",
    ];

    registrationPatterns.forEach((pattern) => {
      const container = new NestedContainer();
      const eventOrder: string[] = [];

      pattern.setup(container, eventOrder);
      container.child.atom1.value = 999;

      expect(eventOrder).toEqual(expectedOrder);
    });
  });

  it("parent listeners run before a listener that the child got before the parent connected it, so the order does not depend on the construction order", () => {
    const eventOrder: string[] = [];
    const child = new SimpleAtomContainer();
    child.on("change", () => eventOrder.push("child"));
    class LateParent extends AtomContainer {
      child = child;
      constructor() {
        super();
        this.connectMemberAtoms();
      }
    }
    new LateParent().on("change", () => eventOrder.push("parent"));

    child.atom1.value = 999;
    expect(eventOrder).toEqual(["parent", "child"]);
  });
});
