import cv2
import numpy as np

# Load the image
img = cv2.imread('FRAME.jpg (1).jpeg')
# Convert to grayscale
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
# Threshold to get only white pixels (assuming white is near 255)
_, thresh = cv2.threshold(gray, 240, 255, cv2.THRESH_BINARY)
# Find contours
contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
# Find the largest contour
if contours:
    largest_contour = max(contours, key=cv2.contourArea)
    x, y, w, h = cv2.boundingRect(largest_contour)
    print(f"Largest white box found at x={x}, y={y}, w={w}, h={h}")
else:
    print("No white box found.")
