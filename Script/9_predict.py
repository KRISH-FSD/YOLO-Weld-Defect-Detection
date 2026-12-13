import cv2
from weld_inference import load_weld_model, predict_welds

model = load_weld_model()

print("1. Image Detection")
print("2. Video Detection")
print("3. Live Webcam Detection")

choice = input("Select an option (1/2/3): ")


# Image detection
if choice == "1":

    path = input("Enter image path: ").strip('"')
    image = cv2.imread(path)

    if image is None:
        print("Unable to read image.")

    else:
        output = predict_welds(model, image).plot()

        cv2.imshow("Weld Detection", output)
        cv2.waitKey(0)
        cv2.destroyAllWindows()


# Video and webcam detection
elif choice in ["2", "3"]:

    if choice == "2":
        source = input("Enter video path: ").strip('"')
    else:
        source = 0

    cap = cv2.VideoCapture(source)

    if not cap.isOpened():
        print("Unable to open video or webcam.")

    try:
        while cap.isOpened():

            ret, frame = cap.read()

            if not ret:
                break

            output = predict_welds(model, frame).plot()

            cv2.imshow("Weld Detection", output)

            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

    finally:
        cap.release()
        cv2.destroyAllWindows()

else:
    print("Invalid option.")
