// PHASE 2 FIX #9: Client-side form validation

export interface EventFormData {
  name?: string;
  description?: string;
  category?: string;
  subCategory?: string;
  date?: string;
  time?: string;
  city?: string;
  venueName?: string;
  venueAddress?: string;
  totalTicketsAvailable?: number;
  ticketCategories?: Array<{
    name: string;
    price: number;
    capacity: number;
  }>;
}

export interface ValidationErrors {
  [key: string]: string;
}

export const validateEventForm = (data: EventFormData): ValidationErrors => {
  const errors: ValidationErrors = {};

  // Required fields
  if (!data.name?.trim()) {
    errors.name = 'Event name is required';
  } else if (data.name.length < 3) {
    errors.name = 'Event name must be at least 3 characters';
  } else if (data.name.length > 255) {
    errors.name = 'Event name must not exceed 255 characters';
  }

  if (!data.description?.trim()) {
    errors.description = 'Event description is required';
  } else if (data.description.length < 10) {
    errors.description = 'Event description must be at least 10 characters';
  } else if (data.description.length > 5000) {
    errors.description = 'Event description must not exceed 5000 characters';
  }

  if (!data.category) {
    errors.category = 'Event category is required';
  }

  if (!data.date) {
    errors.date = 'Event date is required';
  } else {
    const eventDate = new Date(data.date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (eventDate < today) {
      errors.date = 'Event date cannot be in the past';
    }

    // Optional: Check if date is too far in future (more than 2 years)
    const twoYearsFromNow = new Date();
    twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);
    if (eventDate > twoYearsFromNow) {
      errors.date = 'Event date cannot be more than 2 years in the future';
    }
  }

  if (!data.time?.trim()) {
    errors.time = 'Event time is required';
  } else if (!/^\d{2}:\d{2}$/.test(data.time)) {
    errors.time = 'Event time must be in HH:MM format';
  }

  if (!data.city?.trim()) {
    errors.city = 'City is required';
  } else if (data.city.length < 2) {
    errors.city = 'City name must be at least 2 characters';
  }

  if (!data.venueName?.trim()) {
    errors.venueName = 'Venue name is required';
  } else if (data.venueName.length < 3) {
    errors.venueName = 'Venue name must be at least 3 characters';
  } else if (data.venueName.length > 255) {
    errors.venueName = 'Venue name must not exceed 255 characters';
  }

  if (data.venueAddress && data.venueAddress.length > 1000) {
    errors.venueAddress = 'Venue address must not exceed 1000 characters';
  }

  // Validate ticket categories
  if (!data.ticketCategories || data.ticketCategories.length === 0) {
    errors.ticketCategories = 'At least one ticket category is required';
  } else {
    let totalCapacity = 0;

    for (let i = 0; i < data.ticketCategories.length; i++) {
      const category = data.ticketCategories[i];

      if (!category.name?.trim()) {
        errors[`category_${i}_name`] = 'Category name is required';
      } else if (category.name.length < 2) {
        errors[`category_${i}_name`] = 'Category name must be at least 2 characters';
      }

      if (!category.price || category.price < 0) {
        errors[`category_${i}_price`] = 'Price must be a positive number';
      } else if (category.price > 999999) {
        errors[`category_${i}_price`] = 'Price cannot exceed 999999';
      }

      if (!category.capacity || category.capacity <= 0) {
        errors[`category_${i}_capacity`] = 'Capacity must be at least 1';
      } else if (category.capacity > 1000000) {
        errors[`category_${i}_capacity`] = 'Capacity cannot exceed 1000000';
      }

      totalCapacity += category.capacity || 0;
    }

    // Check total capacity against available tickets
    if (data.totalTicketsAvailable && totalCapacity > data.totalTicketsAvailable) {
      errors.ticketCapacity = `Total category capacity (${totalCapacity}) cannot exceed total available tickets (${data.totalTicketsAvailable})`;
    }
  }

  // Validate total tickets available
  if (data.totalTicketsAvailable !== undefined) {
    if (data.totalTicketsAvailable <= 0) {
      errors.totalTicketsAvailable = 'Total tickets available must be at least 1';
    } else if (data.totalTicketsAvailable > 1000000) {
      errors.totalTicketsAvailable = 'Total tickets cannot exceed 1000000';
    }
  }

  return errors;
};

// Validate individual field for real-time feedback
export const validateField = (
  fieldName: string,
  value: any,
  formData: EventFormData
): string | null => {
  switch (fieldName) {
    case 'name':
      if (!value?.trim()) return 'Event name is required';
      if (value.length < 3) return 'Event name must be at least 3 characters';
      if (value.length > 255) return 'Event name must not exceed 255 characters';
      break;

    case 'description':
      if (!value?.trim()) return 'Event description is required';
      if (value.length < 10) return 'Event description must be at least 10 characters';
      if (value.length > 5000) return 'Event description must not exceed 5000 characters';
      break;

    case 'category':
      if (!value) return 'Event category is required';
      break;

    case 'date':
      if (!value) return 'Event date is required';
      const eventDate = new Date(value);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (eventDate < today) return 'Event date cannot be in the past';
      break;

    case 'time':
      if (!value?.trim()) return 'Event time is required';
      if (!/^\d{2}:\d{2}$/.test(value)) return 'Event time must be in HH:MM format';
      break;

    case 'city':
      if (!value?.trim()) return 'City is required';
      if (value.length < 2) return 'City name must be at least 2 characters';
      break;

    case 'venueName':
      if (!value?.trim()) return 'Venue name is required';
      if (value.length < 3) return 'Venue name must be at least 3 characters';
      if (value.length > 255) return 'Venue name must not exceed 255 characters';
      break;

    case 'totalTicketsAvailable':
      if (value <= 0) return 'Total tickets available must be at least 1';
      if (value > 1000000) return 'Total tickets cannot exceed 1000000';
      break;
  }

  return null;
};

// Check if form has errors
export const hasErrors = (errors: ValidationErrors): boolean => {
  return Object.keys(errors).length > 0;
};

// Get all error messages as array
export const getErrorMessages = (errors: ValidationErrors): string[] => {
  return Object.values(errors).filter((msg) => !!msg);
};

// Helper to check if a specific field has error
export const getFieldError = (errors: ValidationErrors, fieldName: string): string | null => {
  return errors[fieldName] || null;
};
