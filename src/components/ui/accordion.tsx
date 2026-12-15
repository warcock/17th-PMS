import * as React from 'react'
import { Accordion as BaseAccordion } from '@base-ui/react/accordion'
import { ChevronDown } from 'lucide-react'

// shadcn-style wrapper over Base UI Accordion primitives.
// Usage:
//   <Accordion>
//     <AccordionItem value="item-1">
//       <AccordionTrigger>Question</AccordionTrigger>
//       <AccordionContent>Answer</AccordionContent>
//     </AccordionItem>
//   </Accordion>

interface AccordionProps extends Omit<React.ComponentProps<typeof BaseAccordion.Root>, 'className'> {
  className?: string
  /** single (default) or allow multiple open panels */
  multiple?: boolean
}

export function Accordion({ className, children, ...props }: AccordionProps) {
  return (
    <BaseAccordion.Root className={className} {...props}>
      {children}
    </BaseAccordion.Root>
  )
}

export function AccordionItem({ className, ...props }: React.ComponentProps<typeof BaseAccordion.Item>) {
  return <BaseAccordion.Item className={`border-b border-lineSoft last:border-b-0 ${className ?? ''}`} {...props} />
}

export function AccordionTrigger({ className, children, ...props }: React.ComponentProps<typeof BaseAccordion.Trigger>) {
  return (
    <BaseAccordion.Header className="flex">
      <BaseAccordion.Trigger
        className={`group flex flex-1 items-center justify-between gap-4 py-4 text-left text-[14px] font-medium text-ink cursor-pointer outline-none [&[data-disabled]]:opacity-50 [&[data-disabled]]:cursor-not-allowed`}
        {...props}
      >
        {children}
        <ChevronDown
          size={16}
          className="text-muted shrink-0 transition-transform duration-200 group-data-[panel-open]:rotate-180"
        />
      </BaseAccordion.Trigger>
    </BaseAccordion.Header>
  )
}

export function AccordionContent({ className, children, ...props }: React.ComponentProps<typeof BaseAccordion.Panel>) {
  return (
    <BaseAccordion.Panel
      className="h-[var(--accordion-panel-height)] overflow-hidden text-[13.5px] text-inkSoft leading-relaxed transition-[height] duration-200 ease-out data-[starting-style]:h-0 data-[ending-style]:h-0"
      {...props}
    >
      <div className={`pb-5 ${className ?? ''}`}>{children}</div>
    </BaseAccordion.Panel>
  )
}
