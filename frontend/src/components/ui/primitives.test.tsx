import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Badge, Input, Toggle } from '@/components/ui/primitives'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

describe('Badge', () => {
  it('renders children with variant classes', () => {
    render(<Badge variant="destructive">expired</Badge>)
    const el = screen.getByText('expired')
    expect(el.className).toContain('destructive')
  })

  it('default variant applies', () => {
    render(<Badge data-testid="b">x</Badge>)
    const el = screen.getByTestId('b')
    expect(el.className).toContain('rounded-full')
  })
})

describe('Input', () => {
  it('accepts value and placeholder', () => {
    render(<Input placeholder="you@example.com" value="" onChange={() => {}} readOnly />)
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
  })
})

describe('Toggle', () => {
  it('reflects checked state via aria', () => {
    const { rerender } = render(<Toggle checked onChange={() => {}} />)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    rerender(<Toggle checked={false} onChange={() => {}} />)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })
})

describe('Button', () => {
  it('renders text and handles clicks', () => {
    let clicked = 0
    render(<Button onClick={() => clicked++}>Add Account</Button>)
    screen.getByText('Add Account').click()
    expect(clicked).toBe(1)
  })

  it('disabled buttons are inert', () => {
    let clicked = 0
    render(<Button disabled onClick={() => clicked++}>nope</Button>)
    screen.getByText('nope').click()
    expect(clicked).toBe(0)
  })
})

describe('Card', () => {
  it('renders header/title/content structure', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent>
          <p>body text</p>
        </CardContent>
      </Card>,
    )
    expect(screen.getByText('Account')).toBeInTheDocument()
    expect(screen.getByText('body text')).toBeInTheDocument()
  })

  it('glass variant is default', () => {
    render(<Card data-testid="c">x</Card>)
    expect(screen.getByTestId('c').className).toContain('glass-card')
  })

  it('solid variant applies bg-solid-card', () => {
    render(<Card data-testid="c" variant="solid">x</Card>)
    expect(screen.getByTestId('c').className).toContain('bg-solid-card')
  })
})
